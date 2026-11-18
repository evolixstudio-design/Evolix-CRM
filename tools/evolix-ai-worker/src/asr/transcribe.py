#!/usr/bin/env python3
"""
Evolix OS - Sprint 8.3: Local Multilingual Speech-to-Text Transcription Engine
Powered by faster-whisper (CTranslate2 INT8 quantized Whisper) on Windows CPU.
Enhancements:
- Peak & DC audio normalization for low-volume and noisy call audio
- Contextual domain prompting (initial_prompt) for Indian names, currency (₹, INR, rupees), and Hinglish code-switching
- Tuned Silero VAD parameters (min_silence_duration_ms=350, speech_pad_ms=250) for rapid speech preservation
- Indian currency entity normalization and number formatting
- Rigorous human-review abstention gate (< 0.70 confidence threshold)
"""

import sys
import os
import io
import re
import json
import math
import time
import wave
import argparse
import tracemalloc
import numpy as np

DEFAULT_INDIAN_CRM_PROMPT = (
    "नमस्ते, hello. Evolix OS CRM discovery call. "
    "Indian business discussion with Dr. Ananya Mehta, Mehta Dental Clinics Mumbai, "
    "Vikram Malhotra, PropWealth Real Estate, Rahul, Surat Garments Wholesale, "
    "Singhania Industries, Priya, Anand, Suresh, Karthik, Deepak. "
    "Terms: ₹, INR, rupees, lakhs, crores, GST, 18%, quotation, proposal, advance, token amount, milestone. "
    "Services: WhatsApp Cloud API, appointment booking, website redesign, B2B ecommerce, catalog, ERP, "
    "Next.js, React Native, Tailwind, sub-second speed, subchunk, delivery, Thursday, Monday, payment."
)

def normalize_audio_samples(data: np.ndarray) -> np.ndarray:
    """
    Applies DC offset elimination and peak RMS normalization to -1 dBFS headroom (0.95 peak).
    Essential for leveling low-gain microphone recordings and noisy mobile lines.
    """
    if len(data) == 0:
        return data

    # 1. DC offset removal
    data = data - np.mean(data)

    # 2. Peak normalization
    max_val = np.max(np.abs(data))
    if max_val > 1e-4:
        data = (data / max_val) * 0.95

    return data.astype(np.float32)

def load_audio_array(file_path: str, target_sr: int = 16000) -> np.ndarray:
    """
    Decodes audio into float32 16kHz mono numpy array with audio normalization.
    Uses native Python wave for WAV files, or PyAV for MP3/M4A/OGG.
    """
    lower = file_path.lower()
    if lower.endswith(".wav"):
        with wave.open(file_path, "rb") as wf:
            sr = wf.getframerate()
            n_ch = wf.getnchannels()
            sw = wf.getsampwidth()
            frames = wf.readframes(wf.getnframes())

            if sw == 2:
                data = np.frombuffer(frames, dtype=np.int16).astype(np.float32) / 32768.0
            elif sw == 1:
                data = (np.frombuffer(frames, dtype=np.uint8).astype(np.float32) - 128.0) / 128.0
            else:
                data = np.frombuffer(frames, dtype=np.int32).astype(np.float32) / 2147483648.0

            if n_ch > 1:
                data = data.reshape(-1, n_ch).mean(axis=1)

            if sr != target_sr:
                target_len = int(len(data) * target_sr / sr)
                data = np.interp(
                    np.linspace(0, len(data), target_len, endpoint=False),
                    np.arange(len(data)),
                    data
                ).astype(np.float32)

            return normalize_audio_samples(data)
    else:
        import av
        with av.open(file_path, mode="r") as container:
            resampler = av.AudioResampler(format="fltp", layout="mono", rate=target_sr)
            raw = []
            for frame in container.decode(audio=0):
                for resampled in resampler.resample(frame):
                    raw.append(resampled.to_ndarray())
            if not raw:
                return np.zeros(0, dtype=np.float32)
            data = np.concatenate(raw, axis=1).squeeze().astype(np.float32)
            return normalize_audio_samples(data)

def normalize_indian_entities(text: str) -> str:
    """
    Standardizes Indian currency and business expressions.
    Converts 'Rs. 65,000' or '65,000 rupees' -> '₹65,000'.
    """
    if not text:
        return text

    # Replace Rs. / INR / Rs with ₹
    t = re.sub(r'(?:Rs\.?|INR)\s*([0-9,]+)', r'₹\1', text, flags=re.IGNORECASE)
    # Replace trailing 'rupees' / 'rupee' with ₹
    t = re.sub(r'([0-9,]+)\s*(?:rupees?|INR)\b', r'₹\1', t, flags=re.IGNORECASE)
    # Clean whitespace directly after ₹
    t = re.sub(r'₹\s+([0-9])', r'₹\1', t)
    return t.strip()

def parse_args():
    parser = argparse.ArgumentParser(description="Evolix OS Sprint 8.3 faster-whisper local ASR runner")
    parser.add_argument("--audio", required=True, help="Path to audio file (WAV, MP3, M4A, OGG)")
    parser.add_argument("--model", default="small", choices=["tiny", "base", "small", "medium"], help="Whisper model size")
    parser.add_argument("--compute-type", default="int8", choices=["int8", "float16", "float32", "int8_float16"], help="Quantization / compute precision")
    parser.add_argument("--device", default="cpu", choices=["cpu", "cuda", "auto"], help="Hardware compute device")
    parser.add_argument("--language", default=None, help="Language code hint ('hi', 'en', or None for auto)")
    parser.add_argument("--initial-prompt", default=None, help="Contextual vocabulary and domain prompt")
    parser.add_argument("--beam-size", type=int, default=5, help="Beam size for beam search")
    parser.add_argument("--vad", action="store_true", default=True, help="Enable Silero VAD filter")
    return parser.parse_args()

def main():
    args = parse_args()

    if not os.path.exists(args.audio):
        print(json.dumps({"error": f"Audio file not found: {args.audio}"}), file=sys.stderr)
        sys.exit(1)

    tracemalloc.start()
    start_time = time.perf_counter()

    try:
        from faster_whisper import WhisperModel
    except ImportError as e:
        print(json.dumps({"error": f"faster-whisper is not installed in current environment: {str(e)}"}), file=sys.stderr)
        sys.exit(2)

    # Initialize model with configurable device and quantization
    device = args.device
    compute_type = args.compute_type
    model = WhisperModel(args.model, device=device, compute_type=compute_type)

    language_hint = None
    if args.language and args.language not in ("auto", "hinglish"):
        language_hint = args.language

    # Load audio array into 16kHz mono float32 with peak normalization
    audio_array = load_audio_array(args.audio, target_sr=16000)
    audio_duration = round(len(audio_array) / 16000.0, 2)

    # Contextual domain prompt for Indian business terms, currency, and Hinglish code-switching
    prompt = args.initial_prompt if args.initial_prompt is not None else DEFAULT_INDIAN_CRM_PROMPT

    # Run neural transcription with tuned VAD and temperature fallback
    segments_gen, info = model.transcribe(
        audio_array,
        beam_size=args.beam_size,
        language=language_hint,
        initial_prompt=prompt,
        vad_filter=args.vad,
        vad_parameters=dict(
            min_silence_duration_ms=350,
            speech_pad_ms=250,
        ),
        temperature=[0.0, 0.2, 0.4]
    )

    detected_lang = info.language
    lang_probability = round(info.language_probability, 4)

    segments = []
    full_text_parts = []
    total_confidence = 0.0
    uncertainty_flags = []

    for seg in segments_gen:
        raw_seg_text = seg.text.strip()
        if not raw_seg_text:
            continue

        seg_text = normalize_indian_entities(raw_seg_text)

        try:
            confidence = min(1.0, max(0.0, math.exp(seg.avg_logprob)))
        except OverflowError:
            confidence = 0.0

        confidence = round(confidence, 4)
        total_confidence += confidence

        start_sec = round(seg.start, 2)
        end_sec = round(seg.end, 2)
        no_speech_prob = round(getattr(seg, "no_speech_prob", 0.0), 4)

        if confidence < 0.65:
            uncertainty_flags.append(
                f"Low confidence ({confidence:.2f}) at [{start_sec}s - {end_sec}s]: '{seg_text[:40]}...'"
            )
        if no_speech_prob > 0.45:
            uncertainty_flags.append(
                f"High non-speech/noise probability ({no_speech_prob:.2f}) at [{start_sec}s - {end_sec}s]"
            )

        segments.append({
            "speaker": "Speaker",  # Acoustic diarization disclaimer: role disambiguated via LLM turn structure
            "text": seg_text,
            "startSecond": start_sec,
            "endSecond": end_sec,
            "confidence": confidence,
            "language": detected_lang,
            "noSpeechProb": no_speech_prob
        })
        full_text_parts.append(seg_text)

    elapsed_time = round(time.perf_counter() - start_time, 3)
    current_mem, peak_mem = tracemalloc.get_traced_memory()
    tracemalloc.stop()

    peak_ram_mb = round(peak_mem / (1024 * 1024), 2)
    num_segs = len(segments)
    avg_confidence = round(total_confidence / max(num_segs, 1), 4) if num_segs > 0 else 0.0
    raw_text = "\n".join(full_text_parts)

    # Determine if Hinglish
    has_devanagari = any("\u0900" <= char <= "\u097f" for char in raw_text)
    has_latin = any(char.isascii() and char.isalpha() for char in raw_text)
    
    hinglish_markers = {
        "haan", "nahi", "acha", "theek", "karna", "chahiye", "rupaye", "lakh", "crore",
        "bhai", "ji", "aap", "hum", "hoga", "hain", "karein", "bhej", "bhejiye", "namaste",
        "bilkul", "kitna", "kab", "kya", "shuru", "pehle", "baad", "mein", "aur", "toh",
        "sir", "karo", "karenge", "diya", "denge"
    }
    words_lower = set(re.findall(r"\b[a-z]+\b", raw_text.lower()))
    has_hinglish_words = len(words_lower.intersection(hinglish_markers)) >= 2

    final_lang = detected_lang
    if (has_devanagari and has_latin) or (has_latin and has_hinglish_words) or (has_devanagari and has_hinglish_words):
        final_lang = "hinglish"
    elif detected_lang not in ("hi", "en"):
        final_lang = "hi" if has_devanagari else "en"

    # Human Review Abstention Gate (< 0.70 confidence threshold or noise flags)
    requires_abstention = avg_confidence < 0.70 or (num_segs == 0 and audio_duration > 5)
    abstention_reason = None

    if requires_abstention:
        abstention_reason = (
            f"Average acoustic confidence ({avg_confidence:.2f}) is below the required 0.70 reliability threshold. "
            f"Automatic CRM actions blocked; manual human verification mandated."
        )
        uncertainty_flags.insert(
            0,
            f"Low acoustic clarity detected (average confidence {avg_confidence:.2f} < 0.70 threshold). "
            f"Automatic CRM mutation blocked; human verification required."
        )

    output = {
        "rawText": raw_text,
        "detectedLanguage": final_lang,
        "languageProbability": lang_probability,
        "averageConfidence": avg_confidence,
        "durationSeconds": audio_duration,
        "segments": segments,
        "uncertaintyFlags": uncertainty_flags,
        "requiresHumanAbstention": requires_abstention,
        "abstentionReason": abstention_reason,
        "telemetry": {
            "model": args.model,
            "executionTimeSeconds": elapsed_time,
            "peakMemoryMb": peak_ram_mb,
            "device": "cpu",
            "computeType": "int8"
        }
    }

    print(json.dumps(output, ensure_ascii=False))

if __name__ == "__main__":
    main()
