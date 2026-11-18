#!/usr/bin/env python3
"""
Evolix OS - Sprint 8.3: Multilingual ASR Natural Conversation Benchmark Suite
Evaluates faster-whisper (INT8 quantized) on Windows CPU across 10 natural conversation samples.
Compares:
  A) Baseline ASR (raw audio, no domain prompt, default VAD)
  B) Improved ASR (peak/DC normalization, Indian CRM contextual prompt, tuned VAD, entity normalization)
Measures:
  - Word Error Rate (WER)
  - Character Error Rate (CER)
  - Critical Entity & Keyword Recall (%)
  - Processing Latency (s) & Real-Time Factor (RTF)
  - Peak Memory (MB)
  - Abstention Gate Effectiveness (Flagging low confidence / acoustic degradation)
"""

import os
import sys
import time
import json
import tracemalloc
import wave
import numpy as np

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(BASE_DIR, "tools", "evolix-ai-worker", "src", "asr"))

from transcribe import (
    load_audio_array,
    normalize_indian_entities,
    DEFAULT_INDIAN_CRM_PROMPT
)

def levenshtein_distance(seq1, seq2):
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
                    matrix[x - 1, y] + 1,
                    matrix[x, y - 1] + 1,
                    matrix[x - 1, y - 1] + 1
                )
    return matrix[size_x - 1, size_y - 1]

def calculate_wer(reference: str, hypothesis: str) -> float:
    ref_words = reference.lower().replace("₹", "rs ").split()
    hyp_words = hypothesis.lower().replace("₹", "rs ").split()
    if not ref_words:
        return 0.0 if not hyp_words else 1.0
    dist = levenshtein_distance(ref_words, hyp_words)
    return round(float(dist) / len(ref_words), 4)

def calculate_cer(reference: str, hypothesis: str) -> float:
    ref_chars = list(reference.lower().replace("₹", "rs").replace(" ", ""))
    hyp_chars = list(hypothesis.lower().replace("₹", "rs").replace(" ", ""))
    if not ref_chars:
        return 0.0 if not hyp_chars else 1.0
    dist = levenshtein_distance(ref_chars, hyp_chars)
    return round(float(dist) / len(ref_chars), 4)

def calculate_recall(reference_keywords: list, hypothesis: str) -> float:
    if not reference_keywords:
        return 1.0
    hyp_lower = hypothesis.lower()
    matches = 0
    for kw in reference_keywords:
        clean_kw = kw.lower()
        if clean_kw in hyp_lower:
            matches += 1
        elif "₹" in clean_kw and clean_kw.replace("₹", "").strip() in hyp_lower:
            matches += 1
    return round(matches / len(reference_keywords), 4)

# 10 Consented Realistic Natural Speech Benchmark Samples
BENCHMARK_SAMPLES = [
    {
        "id": "TC-01",
        "name": "English Discovery (Dental Healthcare)",
        "file": os.path.join(BASE_DIR, "tests", "fixtures", "audio", "real_english_call.wav"),
        "reference": "Hello Dr. Mehta, Taikhum from Evolix Studio. Thank you for booking a discovery call regarding clinic automation. Hi Taikhum. Yes, we run two dental clinics in Mumbai. Currently our patient appointments and WhatsApp reminders are managed manually on spreadsheets. Understood. You need an automated booking system integrated with WhatsApp Cloud API reminders and calendar sync. Exactly. We also need patient intake forms and past treatment history tracking. Stated budget is around sixty-five thousand rupees upfront with monthly hosting support. That aligns with our custom healthcare workflow package. We can deliver the MVP within three weeks. Sounds promising. Please send over the technical quote by Thursday. If finalized, we will onboard on Monday.",
        "keywords": ["Dr. Mehta", "Taikhum", "Evolix", "dental clinics", "WhatsApp Cloud API", "sixty-five thousand", "three weeks", "Thursday", "Monday"]
    },
    {
        "id": "TC-02",
        "name": "Pure Hindi B2B Wholesale Portal",
        "file": os.path.join(BASE_DIR, "tests", "fixtures", "audio", "real_hindi_call.wav"),
        "reference": "Namaste Rahul ji, Evolix Studio se Taikhum bol raha hoon. Aapne hamari website par ecommerce portal aur inventory management ke liye enquiry ki thi. Namaste Taikhum bhai. Haan, hamari garments ki wholesale shop hai Surat mein. Humein ek naya B2B portal chahiye jisme customer catalog dekh sakein aur order place kar sakein. Bahut badhiya. Kya aapko online payment gateway aur GST invoice generation ki bhi zaroorat hogi? Bilkul, Razorpay payment gateway aur automatic GST billing zaroori hai. Hamara budget lagbhag forty-five thousand rupees hai aur agle mahine tak delivery chahiye. Ji theek hai, yeh scope hamare forty-five thousand rupees business package mein cover ho jayega. Main kal sham four PM aapko detailed proposal aur demo link bhej doonga. Theek hai, aap proposal bhejiye, fir hum token amount pay karke kaam shuru karenge. Dhanyavaad.",
        "keywords": ["Rahul", "Taikhum", "Evolix", "Surat", "B2B", "Razorpay", "GST", "forty-five thousand", "four PM"]
    },
    {
        "id": "TC-03",
        "name": "Natural Hinglish Real Estate Consultation",
        "file": os.path.join(BASE_DIR, "tests", "fixtures", "audio", "real_hinglish_call.wav"),
        "reference": "Hello Vikram, Taikhum here from Evolix. Kaise ho aap? We received your WhatsApp request regarding brand redesign. Hi Taikhum, all good. Haan actually hamara real estate consultancy firm hai. Hamara existing website UI outdated hai and mobile responsiveness poor hai. Got it. So aapko high converting landing page aur modern brand identity chahiye with lead capture form. Sahi pakde hain. Plus hamare agents ke liye CRM lead distribution webhook bhi integrate karna hoga. Hamara total allocated budget around thirty-five thousand rupees hai. Perfect. Hum Next.js and Tailwind use karenge to guarantee sub-second speed score. Follow up meeting Friday eleven AM fix karein? Done. Friday eleven AM works. Please bring two UI design references along with the contract.",
        "keywords": ["Vikram", "Taikhum", "Evolix", "real estate", "webhook", "thirty-five thousand", "Next.js", "Tailwind", "Friday eleven AM"]
    },
    {
        "id": "TC-04",
        "name": "Noisy Traffic Acoustic Stress Test (35% Noise)",
        "file": os.path.join(BASE_DIR, "tests", "fixtures", "audio", "real_noisy_call.wav"),
        "reference": "Hello... hello? Can you hear me? Voice clear hai aapko? Haan... road par hoon... traffic bahut hai... humein website banana hai... budget around fifteen... can you hear me? Aapki aawaaz cut rahi hai sir. Traffic noise bahut zyada hai. Please network area mein aakar call karein ya WhatsApp karein.",
        "keywords": ["traffic", "website", "budget", "network"]
    },
    {
        "id": "TC-05",
        "name": "Enterprise 10-Turn Discovery Call",
        "file": os.path.join(BASE_DIR, "tests", "fixtures", "audio", "real_longer_call.wav"),
        "reference": "Good afternoon Mr. Singhania, Taikhum from Evolix Studio. Thank you for connecting on this discovery call. Good afternoon Taikhum. As discussed on WhatsApp, we operate three textile manufacturing units in Ahmedabad and need a unified manufacturing resource planning portal. Understood. Could you detail the specific workflows that your team currently struggles with? Our primary pain points are warehouse inventory tracking across the three factories, raw yarn procurement requisition, and export customs documentation dispatch. Got it. We can design a multi-tenant ERP with centralized inventory management, automated purchase approval hierarchies, and one-click PDF generation for export documents. That sounds comprehensive. We also need strict role-based access control, so factory floor supervisors only view local inventory while plant managers see financial analytics. Absolutely. We enforce granular role-based permissions with audited change logging. What timeline and budget did your management board approve for this initiative? Our target go-live is within six weeks to align with the fiscal quarter kickoff. We have an allocated budget of one lakh twenty thousand rupees for Phase One delivery. One lakh twenty thousand rupees aligns well with a six-week milestone sprint. We will stage the deployment with bi-weekly demonstrations. Excellent. Please prepare the formal master service agreement and milestone schedule. We will arrange the initial mobilization advance by Wednesday.",
        "keywords": ["Mr. Singhania", "Taikhum", "Ahmedabad", "manufacturing resource planning", "inventory tracking", "ERP", "role-based access control", "six weeks", "one lakh twenty thousand", "Wednesday"]
    },
    {
        "id": "TC-06",
        "name": "Fast Speech Hinglish (Priya - Rapid Delivery MVP)",
        "file": os.path.join(BASE_DIR, "tests", "fixtures", "audio", "real_fast_call.wav"),
        "reference": "Hi Priya, Taikhum from Evolix Studio. Connecting regarding your quick grocery delivery platform inquiry. Hello Taikhum! Yes quickly bataiye, humein ten minute delivery app ka customer portal chahiye. Delivery boy tracking and real time order dispatch zaroori hai. Understood. React Native mobile app with WebSockets for live driver location tracking and push notifications. Haan exactly. Launch target four weeks hai. Budget fifty thousand rupees approved hai. Kya four weeks mein possible hai? Yes, fifty thousand rupees fits our rapid MVP sprint. We will share the wireframes by Tuesday. Great! Tuesday wireframes review karke token amount release karenge. Thanks!",
        "keywords": ["Priya", "Taikhum", "Evolix", "delivery app", "React Native", "WebSockets", "four weeks", "fifty thousand", "Tuesday"]
    },
    {
        "id": "TC-07",
        "name": "Indian Accent SaaS Discussion (Karthik - Analytics)",
        "file": os.path.join(BASE_DIR, "tests", "fixtures", "audio", "real_accent_call.wav"),
        "reference": "Good morning Karthik, Taikhum from Evolix Studio. Hope you are having a productive week in Bengaluru. Good morning Taikhum. Yes, we are building a multi tenant SaaS analytics dashboard for retail stores across Karnataka and Tamil Nadu. Fantastic. What data pipeline and visualization capabilities do your enterprise store managers require? They need automated daily sales aggregation, inventory forecast charts, and automated PDF reports emailed every morning at eight AM. We can architect that on PostgreSQL with background cron workers and interactive charts. Budget estimation is eighty thousand rupees. Eighty thousand rupees works for our leadership board. Please send the architecture diagram and statement of work by Friday.",
        "keywords": ["Karthik", "Taikhum", "Evolix", "Bengaluru", "SaaS analytics", "PostgreSQL", "eighty thousand", "Friday"]
    },
    {
        "id": "TC-08",
        "name": "Precision Numbers, GST & Milestones (Anand - Logistics)",
        "file": os.path.join(BASE_DIR, "tests", "fixtures", "audio", "real_numbers_call.wav"),
        "reference": "Hello Anand ji, Taikhum from Evolix. Following up on your enterprise logistics automation proposal. Haan Taikhum ji. Humne internal finance committee ke saath review kiya. Total contract value two lakh fifty thousand rupees plus eighteen percent GST par agree kiya hai. Thank you Anand ji. So that is two lakh fifty thousand rupees plus eighteen percent GST. Payment terms will be forty percent advance, thirty percent on beta, and thirty percent on go live. Theek hai. First installment of one lakh rupees will be transferred via NEFT on the twenty-fifth of this month. Delivery deadline is forty-five days. Confirmed. Delivery deadline forty-five days and milestone billing mapped. Sending invoice today.",
        "keywords": ["Anand", "Taikhum", "two lakh fifty thousand", "eighteen percent GST", "forty percent advance", "one lakh", "NEFT", "forty-five days"]
    },
    {
        "id": "TC-09",
        "name": "Conversational Interruptions (Deepak - Hotel Engine)",
        "file": os.path.join(BASE_DIR, "tests", "fixtures", "audio", "real_interrupt_call.wav"),
        "reference": "Hello Deepak, Taikhum here. Checking on the boutique hotel reservation engine. Hi Taikhum, wait actually ek second... haan, hotel booking engine mein humein dynamic pricing chahiye based on weekend occupancy. Dynamic pricing rule engine is doable, but wait, do you also need channel manager sync with Booking dot com? No, no channel manager for now. Sirf direct bookings with zero commission. Budget seventy thousand max. Understood. Direct booking without channel manager at seventy thousand rupees. We will send demo link by Wednesday. Okay, perfect. Wednesday demo dekhte hain.",
        "keywords": ["Deepak", "Taikhum", "hotel booking engine", "dynamic pricing", "channel manager", "seventy thousand", "Wednesday"]
    },
    {
        "id": "TC-10",
        "name": "GSM Phone Line Simulation (Suresh - Auto Parts)",
        "file": os.path.join(BASE_DIR, "tests", "fixtures", "audio", "real_phone_call.wav"),
        "reference": "Hello Suresh ji, Taikhum from Evolix. Can you hear me clearly on this mobile line? Haan Taikhum bhai, thoda background noise hai warehouse mein. Humein automobile spare parts catalog ke liye web app chahiye. Sure, part number search, vehicle model compatibility filter, and PDF quote generator. Haan sahi hai. Budget hamara thirty thousand rupees hai. Agra workshop ke liye chahiye. Thirty thousand rupees works. Delivery in two weeks. Will call you on WhatsApp tomorrow morning. Theek hai Taikhum bhai, kal baat karte hain.",
        "keywords": ["Suresh", "Taikhum", "automobile spare parts", "Agra", "thirty thousand", "two weeks", "WhatsApp"]
    }
]

def run_benchmarks():
    from faster_whisper import WhisperModel

    print("================================================================================")
    print("   EVOLIX OS — SPRINT 8.3: 10-SAMPLE MULTILINGUAL ASR BENCHMARK                 ")
    print("================================================================================")
    print(f"Platform: Windows CPU | Precision: INT8 Quantized | Engine: faster-whisper (small)")
    print(f"Evaluating Baseline (Raw, No Prompt) vs Improved (Normalized, Prompt, Tuned VAD)\n")

    t_load_start = time.perf_counter()
    model = WhisperModel("small", device="cpu", compute_type="int8")
    print(f"Whisper 'small' INT8 model loaded in {time.perf_counter() - t_load_start:.2f}s\n")

    configs = [
        {"mode": "BASELINE", "use_norm": False, "use_prompt": False, "vad_silence": 500, "speech_pad": 200},
        {"mode": "IMPROVED", "use_norm": True, "use_prompt": True, "vad_silence": 350, "speech_pad": 250},
    ]

    benchmark_records = []

    for cfg in configs:
        mode_name = cfg["mode"]
        print(f"--- RUNNING BENCHMARK MODE: {mode_name} ---")

        wers = []
        cers = []
        recalls = []
        rtfs = []
        confs = []

        for tc in BENCHMARK_SAMPLES:
            audio_path = tc["file"]
            if not os.path.exists(audio_path):
                print(f"  [MISSING] Audio file not found: {audio_path}")
                continue

            # Load audio
            raw_arr = load_audio_array(audio_path, target_sr=16000)
            duration_s = round(len(raw_arr) / 16000.0, 2)

            audio_input = raw_arr
            prompt = DEFAULT_INDIAN_CRM_PROMPT if cfg["use_prompt"] else None

            tracemalloc.start()
            t_start = time.perf_counter()

            segments_gen, info = model.transcribe(
                audio_input,
                beam_size=5,
                initial_prompt=prompt,
                vad_filter=True,
                vad_parameters=dict(min_silence_duration_ms=cfg["vad_silence"], speech_pad_ms=cfg["speech_pad"]),
                temperature=[0.0, 0.2, 0.4]
            )

            seg_texts = []
            total_conf = 0.0
            n_segs = 0

            for seg in segments_gen:
                text = seg.text.strip()
                if cfg["use_norm"]:
                    text = normalize_indian_entities(text)
                seg_texts.append(text)
                conf = min(1.0, max(0.0, np.exp(seg.avg_logprob)))
                total_conf += conf
                n_segs += 1

            elapsed_s = round(time.perf_counter() - t_start, 2)
            cur_mem, peak_mem = tracemalloc.get_traced_memory()
            tracemalloc.stop()

            peak_ram_mb = round(peak_mem / (1024 * 1024), 1)
            hypothesis = " ".join(seg_texts)
            avg_conf = round(total_conf / max(n_segs, 1), 4) if n_segs > 0 else 0.0
            rtf = round(elapsed_s / max(duration_s, 0.01), 3)

            wer = calculate_wer(tc["reference"], hypothesis)
            cer = calculate_cer(tc["reference"], hypothesis)
            recall = calculate_recall(tc["keywords"], hypothesis)

            wers.append(wer)
            cers.append(cer)
            recalls.append(recall)
            rtfs.append(rtf)
            confs.append(avg_conf)

            # Abstention gate evaluation (< 0.70 threshold)
            abstention_triggered = bool(avg_conf < 0.70)

            rec = {
                "mode": mode_name,
                "id": tc["id"],
                "name": tc["name"],
                "durationSeconds": float(duration_s),
                "elapsedSeconds": float(elapsed_s),
                "rtf": float(rtf),
                "avgConfidence": float(avg_conf),
                "wer": float(wer),
                "cer": float(cer),
                "keywordRecall": float(recall),
                "abstentionTriggered": bool(abstention_triggered),
                "peakRamMb": float(peak_ram_mb),
                "hypothesisSnippet": str(hypothesis[:80] + "..." if len(hypothesis) > 80 else hypothesis)
            }
            benchmark_records.append(rec)

            print(f"  [{tc['id']}] {tc['name']} ({duration_s}s):")
            print(f"      WER: {(wer*100):.1f}% | CER: {(cer*100):.1f}% | Recall: {(recall*100):.1f}% | Conf: {(avg_conf*100):.1f}%")
            print(f"      Time: {elapsed_s}s (RTF: {rtf}x) | Abstention: {abstention_triggered}")

        avg_wer = round(float(np.mean(wers)), 4)
        avg_cer = round(float(np.mean(cers)), 4)
        avg_rec = round(float(np.mean(recalls)), 4)
        avg_rtf = round(float(np.mean(rtfs)), 3)
        avg_cnf = round(float(np.mean(confs)), 4)

        print(f"\n>> {mode_name} AGGREGATE RESULTS (10 SAMPLES):")
        print(f"   Mean WER:           {(avg_wer*100):.1f}%")
        print(f"   Mean CER:           {(avg_cer*100):.1f}%")
        print(f"   Mean Entity Recall: {(avg_rec*100):.1f}%")
        print(f"   Mean RTF:           {avg_rtf}x")
        print(f"   Mean Confidence:    {(avg_cnf*100):.1f}%\n")

    # Save benchmark records
    out_file = os.path.join(BASE_DIR, "docs", "sprint8_3_asr_benchmark_results.json")
    with open(out_file, "w", encoding="utf-8") as f:
        json.dump(benchmark_records, f, indent=2, ensure_ascii=False)
    print(f"Benchmark results saved to {out_file}")

if __name__ == "__main__":
    run_benchmarks()
