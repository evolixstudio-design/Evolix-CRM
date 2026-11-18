#!/usr/bin/env python3
"""
Evolix OS - Sprint 8.2: ASR Model Benchmarking Harness
Benchmarks 'tiny', 'base', and 'small' faster-whisper models on Windows CPU (INT8).
Measures:
- Word Error Rate (WER)
- Character Error Rate (CER)
- Critical Entity Recall (Names, Budgets, Services, Deadlines)
- ASR Execution Time & Real-Time Factor (RTF)
- Peak RAM (MB)
- CPU Utilization
"""

import os
import sys
import time
import json
import tracemalloc
import wave
import numpy as np

# Ensure working directory is project root
BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(BASE_DIR, "tools", "evolix-ai-worker", "src", "asr"))

from transcribe import load_audio_array

def levenshtein_distance(seq1, seq2):
    """Calculates edit distance between two sequences (words or characters)."""
    size_x = len(seq1) + 1
    size_y = len(seq2) + 1
    matrix = np.zeros((size_x, size_y), dtype=int)
    for x in range(size_x):
        matrix[x, 0] = x
    for y in range(size_y):
        matrix[0, y] = y

    for x in range(1, size_x):
        for y in range(1, size_y):
            if seq1[x - 1] == seq2[y - 1]:
                matrix[x, y] = matrix[x - 1, y - 1]
            else:
                matrix[x, y] = min(
                    matrix[x - 1, y] + 1,      # deletion
                    matrix[x, y - 1] + 1,      # insertion
                    matrix[x - 1, y - 1] + 1   # substitution
                )
    return matrix[size_x - 1, size_y - 1]

def calculate_wer(reference: str, hypothesis: str) -> float:
    """Calculates Word Error Rate (WER)."""
    ref_words = reference.lower().split()
    hyp_words = hypothesis.lower().split()
    if not ref_words:
        return 0.0 if not hyp_words else 1.0
    dist = levenshtein_distance(ref_words, hyp_words)
    return round(float(dist) / len(ref_words), 4)

def calculate_cer(reference: str, hypothesis: str) -> float:
    """Calculates Character Error Rate (CER)."""
    ref_chars = list(reference.lower().replace(" ", ""))
    hyp_chars = list(hypothesis.lower().replace(" ", ""))
    if not ref_chars:
        return 0.0 if not hyp_chars else 1.0
    dist = levenshtein_distance(ref_chars, hyp_chars)
    return round(float(dist) / len(ref_chars), 4)

def calculate_recall(reference_keywords: list, hypothesis: str) -> float:
    """Measures critical entity recall (% of key business terms found in hypothesis)."""
    if not reference_keywords:
        return 1.0
    hyp_lower = hypothesis.lower()
    matches = 0
    for kw in reference_keywords:
        if kw.lower() in hyp_lower:
            matches += 1
    return round(matches / len(reference_keywords), 4)

BENCHMARK_CASES = [
    {
        "id": "TC-EN-01",
        "name": "English Discovery (Dental Healthcare)",
        "file": os.path.join(BASE_DIR, "tests", "fixtures", "audio", "real_english_call.wav"),
        "reference": "Hello Dr. Mehta, Taikhum from Evolix Studio. Thank you for booking a discovery call regarding clinic automation. Hi Taikhum. Yes, we run two dental clinics in Mumbai. Currently our patient appointments and WhatsApp reminders are managed manually on spreadsheets. Understood. You need an automated booking system integrated with WhatsApp Cloud API reminders and calendar sync. Exactly. We also need patient intake forms and past treatment history tracking. Stated budget is around sixty-five thousand rupees upfront with monthly hosting support. That aligns with our custom healthcare workflow package. We can deliver the MVP within three weeks. Sounds promising. Please send over the technical quote by Thursday. If finalized, we will onboard on Monday.",
        "keywords": ["Dr. Mehta", "Taikhum", "Evolix", "dental clinics", "WhatsApp Cloud API", "sixty-five thousand", "three weeks", "Thursday"]
    },
    {
        "id": "TC-HI-02",
        "name": "Hindi B2B Wholesale Portal",
        "file": os.path.join(BASE_DIR, "tests", "fixtures", "audio", "real_hindi_call.wav"),
        "reference": "Namaste Rahul ji, Evolix Studio se Taikhum bol raha hoon. Aapne hamari website par ecommerce portal aur inventory management ke liye enquiry ki thi. Namaste Taikhum bhai. Haan, hamari garments ki wholesale shop hai Surat mein. Humein ek naya B2B portal chahiye jisme customer catalog dekh sakein aur order place kar sakein. Bahut badhiya. Kya aapko online payment gateway aur GST invoice generation ki bhi zaroorat hogi? Bilkul, Razorpay payment gateway aur automatic GST billing zaroori hai. Hamara budget lagbhag forty-five thousand rupees hai aur agle mahine tak delivery chahiye. Ji theek hai, yeh scope hamare forty-five thousand rupees business package mein cover ho jayega. Main kal sham four PM aapko detailed proposal aur demo link bhej doonga. Theek hai, aap proposal bhejiye, fir hum token amount pay karke kaam shuru karenge. Dhanyavaad.",
        "keywords": ["Rahul", "Taikhum", "Evolix", "Surat", "B2B", "Razorpay", "GST", "forty-five thousand", "four PM"]
    },
    {
        "id": "TC-HING-03",
        "name": "Hinglish Retail E-Commerce",
        "file": os.path.join(BASE_DIR, "tests", "fixtures", "audio", "real_hinglish_call.wav"),
        "reference": "Hello Vikram, Taikhum here from Evolix. Kaise ho aap? We received your WhatsApp request regarding brand redesign. Hi Taikhum, all good. Haan actually hamara real estate consultancy firm hai. Hamara existing website UI outdated hai and mobile responsiveness poor hai. Got it. So aapko high converting landing page aur modern brand identity chahiye with lead capture form. Sahi pakde hain. Plus hamare agents ke liye CRM lead distribution webhook bhi integrate karna hoga. Hamara total allocated budget around thirty-five thousand rupees hai. Perfect. Hum Next.js and Tailwind use karenge to guarantee sub-second speed score. Follow up meeting Friday eleven AM fix karein? Done. Friday eleven AM works. Please bring two UI design references along with the contract.",
        "keywords": ["Vikram", "Taikhum", "Evolix", "real estate", "webhook", "thirty-five thousand", "Next.js", "Tailwind", "Friday eleven AM"]
    },
    {
        "id": "TC-NOISE-04",
        "name": "Noisy Acoustic Stress Test (35% Noise)",
        "file": os.path.join(BASE_DIR, "tests", "fixtures", "audio", "real_noisy_call.wav"),
        "reference": "Hello... hello? Can you hear me? Voice clear hai aapko? Haan... road par hoon... traffic bahut hai... humein website banana hai... budget around fifteen... can you hear me? Aapki aawaaz cut rahi hai sir. Traffic noise bahut zyada hai. Please network area mein aakar call karein ya WhatsApp karein.",
        "keywords": ["traffic", "website", "budget", "network"]
    },
    {
        "id": "TC-LONG-05",
        "name": "Enterprise 10-Turn Discovery Call",
        "file": os.path.join(BASE_DIR, "tests", "fixtures", "audio", "real_longer_call.wav"),
        "reference": "Good afternoon Mr. Singhania, Taikhum from Evolix Studio. Thank you for connecting on this discovery call. Good afternoon Taikhum. As discussed on WhatsApp, we operate three textile manufacturing units in Ahmedabad and need a unified manufacturing resource planning portal. Understood. Could you detail the specific workflows that your team currently struggles with? Our primary pain points are warehouse inventory tracking across the three factories, raw yarn procurement requisition, and export customs documentation dispatch. Got it. We can design a multi-tenant ERP with centralized inventory management, automated purchase approval hierarchies, and one-click PDF generation for export documents. That sounds comprehensive. We also need strict role-based access control, so factory floor supervisors only view local inventory while plant managers see financial analytics. Absolutely. We enforce granular role-based permissions with audited change logging. What timeline and budget did your management board approve for this initiative? Our target go-live is within six weeks to align with the fiscal quarter kickoff. We have an allocated budget of one lakh twenty thousand rupees for Phase One delivery. One lakh twenty thousand rupees aligns well with a six-week milestone sprint. We will stage the deployment with bi-weekly demonstrations. Excellent. Please prepare the formal master service agreement and milestone schedule. We will arrange the initial mobilization advance by Wednesday.",
        "keywords": ["Mr. Singhania", "Taikhum", "Ahmedabad", "manufacturing resource planning", "inventory tracking", "ERP", "role-based access control", "six weeks", "one lakh twenty thousand", "Wednesday"]
    }
]

def benchmark():
    from faster_whisper import WhisperModel

    models = ["tiny", "base", "small"]
    results = []

    print("================================================================================")
    print("   EVOLIX OS — SPRINT 8.2: ASR MULTI-MODEL ACCURACY & PERFORMANCE BENCHMARK     ")
    print("================================================================================")
    print(f"Platform: Windows CPU | Precision: INT8 Quantized | VAD: Silero Enabled")
    print(f"Tested Models: {models}\n")

    for model_name in models:
        print(f"\n--- Benchmarking Model: {model_name.upper()} (faster-whisper INT8) ---")
        t_load_start = time.perf_counter()
        model = WhisperModel(model_name, device="cpu", compute_type="int8")
        load_time = round(time.perf_counter() - t_load_start, 2)
        print(f"  Model loaded in {load_time}s")

        for tc in BENCHMARK_CASES:
            audio_path = tc["file"]
            if not os.path.exists(audio_path):
                print(f"  [SKIP] File not found: {audio_path}")
                continue

            audio_arr = load_audio_array(audio_path, target_sr=16000)
            duration_s = round(len(audio_arr) / 16000.0, 2)

            tracemalloc.start()
            t_start = time.perf_counter()

            segments_gen, info = model.transcribe(
                audio_arr,
                beam_size=5,
                vad_filter=True,
                vad_parameters=dict(min_silence_duration_ms=500)
            )

            seg_texts = []
            total_conf = 0.0
            n_segs = 0
            for seg in segments_gen:
                seg_texts.append(seg.text.strip())
                conf = min(1.0, max(0.0, np.exp(seg.avg_logprob)))
                total_conf += conf
                n_segs += 1

            elapsed_s = round(time.perf_counter() - t_start, 2)
            cur_mem, peak_mem = tracemalloc.get_traced_memory()
            tracemalloc.stop()

            peak_ram_mb = round(peak_mem / (1024 * 1024), 1)
            hypothesis = " ".join(seg_texts)
            avg_conf = round(total_conf / max(n_segs, 1), 4)
            rtf = round(elapsed_s / max(duration_s, 0.01), 3)

            wer = calculate_wer(tc["reference"], hypothesis)
            cer = calculate_cer(tc["reference"], hypothesis)
            recall = calculate_recall(tc["keywords"], hypothesis)

            res = {
                "model": model_name,
                "testId": tc["id"],
                "name": tc["name"],
                "durationSeconds": duration_s,
                "elapsedSeconds": elapsed_s,
                "rtf": rtf,
                "avgConfidence": avg_conf,
                "wer": wer,
                "cer": cer,
                "keywordRecall": recall,
                "peakRamMb": peak_ram_mb,
                "detectedLang": info.language,
                "hypothesisSample": hypothesis[:90] + "..." if len(hypothesis) > 90 else hypothesis
            }
            results.append(res)

            print(f"  [{tc['id']}] {tc['name']} ({duration_s}s audio):")
            print(f"      Time: {elapsed_s}s (RTF: {rtf}x) | Peak RAM: {peak_ram_mb} MB | Conf: {(avg_conf*100):.1f}%")
            print(f"      WER: {(wer*100):.1f}% | CER: {(cer*100):.1f}% | Entity Recall: {(recall*100):.1f}%")
            print(f"      Detected: {info.language.upper()} | Sample: '{res['hypothesisSample']}'")

    # Output JSON summary
    output_path = os.path.join(BASE_DIR, "docs", "sprint8_2_benchmark_raw.json")
    with open(output_path, "w", encoding="utf-8") as f:
        json.dump(results, f, indent=2, ensure_ascii=False)
    print(f"\n✓ Raw benchmark results saved to {output_path}")

if __name__ == "__main__":
    benchmark()
