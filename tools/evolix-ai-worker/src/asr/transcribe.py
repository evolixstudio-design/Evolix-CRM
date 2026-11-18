#!/usr/bin/env python3
"""
Evolix OS - Local Speech-to-Text Transcription Engine
Powered by faster-whisper (CTranslate2 INT8 quantized Whisper) on Windows CPU.
Emits structured JSON to stdout with genuine timestamps, confidences, and uncertainty flags.
"""

import sys
import os
import io
import json
import math
import time
import wave
import argparse
import tracemalloc
import numpy as np

def load_audio_array(file_path: str, target_sr: int = 16000) -> np.ndarray:
    """
    Decodes audio into float32 16kHz mono numpy array.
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

            return data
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
            return np.concatenate(raw, axis=1).squeeze().astype(np.float32)

def parse_args():
    parser = argparse.ArgumentParser(description="Evolix OS faster-whisper local ASR runner")
    parser.add_argument("--audio", required=True, help="Path to audio file (WAV, MP3, M4A, OGG)")
    parser.add_argument("--model", default="small", choices=["tiny", "base", "small", "medium"], help="Whisper model size")
    parser.add_argument("--compute-type", default="int8", choices=["int8", "float16", "float32", "int8_float16"], help="Quantization / compute precision")
    parser.add_argument("--device", default="cpu", choices=["cpu", "cuda", "auto"], help="Hardware compute device")
    parser.add_argument("--language", default=None, help="Language code hint ('hi', 'en', or None for auto)")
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

    # Load audio array into 16kHz mono float32
    audio_array = load_audio_array(args.audio, target_sr=16000)
    audio_duration = round(len(audio_array) / 16000.0, 2)

    # Run neural transcription
    segments_gen, info = model.transcribe(
        audio_array,
        beam_size=args.beam_size,
        language=language_hint,
        vad_filter=args.vad,
        vad_parameters=dict(min_silence_duration_ms=500)
    )

    detected_lang = info.language
    lang_probability = round(info.language_probability, 4)

    segments = []
    full_text_parts = []
    total_confidence = 0.0
    uncertainty_flags = []

    for seg in segments_gen:
        seg_text = seg.text.strip()
        if not seg_text:
            continue

        try:
            confidence = min(1.0, max(0.0, math.exp(seg.avg_logprob)))
        except OverflowError:
            confidence = 0.0

        confidence = round(confidence, 4)
        total_confidence += confidence

        start_sec = round(seg.start, 2)
        end_sec = round(seg.end, 2)
        no_speech_prob = round(getattr(seg, "no_speech_prob", 0.0), 4)

        if confidence < 0.60:
            uncertainty_flags.append(
                f"Low confidence ({confidence:.2f}) at [{start_sec}s - {end_sec}s]: '{seg_text[:40]}...'"
            )
        if no_speech_prob > 0.50:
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
    final_lang = detected_lang
    if has_devanagari and has_latin:
        final_lang = "hinglish"
    elif detected_lang not in ("hi", "en"):
        final_lang = "hi" if has_devanagari else "en"

    if avg_confidence < 0.65 or (num_segs == 0 and audio_duration > 5):
        uncertainty_flags.insert(0, f"Low acoustic clarity detected (average confidence {avg_confidence:.2f} < 0.65 threshold)")

    output = {
        "rawText": raw_text,
        "detectedLanguage": final_lang,
        "languageProbability": lang_probability,
        "averageConfidence": avg_confidence,
        "durationSeconds": audio_duration,
        "segments": segments,
        "uncertaintyFlags": uncertainty_flags,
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
