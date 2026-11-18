import fs from "fs";
import path from "path";
import os from "os";
import crypto from "crypto";
import { execFile } from "child_process";
import { promisify } from "util";
import { fileURLToPath } from "url";
import { CallTranscriptSegment } from "../types.js";

const execFileAsync = promisify(execFile);
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export interface AsrTranscriptionOptions {
  languageHint?: "auto" | "hi" | "en" | "hinglish";
  expectedDurationSeconds?: number;
  modelSize?: "tiny" | "base" | "small" | "medium";
  initialPrompt?: string;
}

export interface AsrTranscriptionOutput {
  rawText: string;
  detectedLanguage: "hi" | "en" | "hinglish";
  averageConfidence: number;
  durationSeconds: number;
  segments: CallTranscriptSegment[];
  uncertaintyFlags: string[];
  requiresHumanAbstention?: boolean;
  abstentionReason?: string;
  speakerAttributionMethod?: string;
  diarizationNotice?: string;
  telemetry?: {
    model: string;
    executionTimeSeconds: number;
    peakMemoryMb: number;
    device: string;
    computeType: string;
  };
}

export class UnsupportedAudioFormatException extends Error {
  constructor(message: string) {
    super(message);
    this.name = "UnsupportedAudioFormatException";
  }
}

export class SsrfSecurityException extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SsrfSecurityException";
  }
}

/**
 * Validates audio container header bytes.
 * Supports:
 * - WAV (RIFF....WAVE)
 * - MP3 (ID3 or MPEG frame sync 0xFF 0xFB/F3/F2)
 * - M4A/AAC (ftyp box)
 * - OGG (OggS)
 */
export function validateAudioContainer(buffer: Buffer): { valid: boolean; format: string; error?: string } {
  if (buffer.length < 12) {
    return { valid: false, format: "unknown", error: "Audio file is truncated or too small (< 12 bytes)" };
  }

  // WAV check: starts with 'RIFF' and bytes 8-11 are 'WAVE'
  if (
    buffer[0] === 0x52 && buffer[1] === 0x49 && buffer[2] === 0x46 && buffer[3] === 0x46 &&
    buffer[8] === 0x57 && buffer[9] === 0x41 && buffer[10] === 0x56 && buffer[11] === 0x45
  ) {
    return { valid: true, format: "wav" };
  }

  // MP3 ID3 header check: 'ID3'
  if (buffer[0] === 0x49 && buffer[1] === 0x44 && buffer[2] === 0x33) {
    return { valid: true, format: "mp3" };
  }

  // MP3 frame sync check: 0xFF followed by 0xFB, 0xF3, or 0xF2
  if (buffer[0] === 0xff && (buffer[1] & 0xe0) === 0xe0) {
    return { valid: true, format: "mp3" };
  }

  // M4A check: bytes 4-7 are 'ftyp'
  if (buffer[4] === 0x66 && buffer[5] === 0x74 && buffer[6] === 0x79 && buffer[7] === 0x70) {
    return { valid: true, format: "m4a" };
  }

  // OGG check: starts with 'OggS'
  if (buffer[0] === 0x4f && buffer[1] === 0x67 && buffer[2] === 0x67 && buffer[3] === 0x53) {
    return { valid: true, format: "ogg" };
  }

  return {
    valid: false,
    format: "unsupported",
    error: "File does not match supported audio container formats (WAV, MP3, M4A, OGG). Magic bytes rejected.",
  };
}

/**
 * Validates URLs against Server-Side Request Forgery (SSRF).
 * Blocks loopback, private RFC1918, link-local, and cloud metadata IPs.
 */
export function validateSafeAudioUrl(urlString: string): { safe: boolean; error?: string } {
  try {
    const parsed = new URL(urlString);
    if (parsed.protocol !== "https:") {
      return { safe: false, error: "Only secure HTTPS URLs are permitted for remote audio fetch." };
    }
    const hostname = parsed.hostname.toLowerCase();
    if (
      hostname === "localhost" ||
      hostname.endsWith(".localhost") ||
      hostname.endsWith(".local") ||
      hostname === "127.0.0.1" ||
      hostname === "::1" ||
      hostname === "0.0.0.0"
    ) {
      return { safe: false, error: "SSRF_BLOCKED: Access to localhost or loopback addresses is forbidden." };
    }

    const ipv4Regex = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/;
    const match = hostname.match(ipv4Regex);
    if (match) {
      const b1 = parseInt(match[1], 10);
      const b2 = parseInt(match[2], 10);
      if (b1 === 127) return { safe: false, error: "SSRF_BLOCKED: Loopback IP forbidden." };
      if (b1 === 10) return { safe: false, error: "SSRF_BLOCKED: RFC1918 private IP forbidden." };
      if (b1 === 172 && b2 >= 16 && b2 <= 31) return { safe: false, error: "SSRF_BLOCKED: RFC1918 private IP forbidden." };
      if (b1 === 192 && b2 === 168) return { safe: false, error: "SSRF_BLOCKED: RFC1918 private IP forbidden." };
      if (b1 === 169 && b2 === 254) return { safe: false, error: "SSRF_BLOCKED: Cloud metadata IP forbidden." };
      if (b1 === 0) return { safe: false, error: "SSRF_BLOCKED: Zero network IP forbidden." };
    }
    return { safe: true };
  } catch (err: any) {
    return { safe: false, error: `Invalid URL format: ${err.message}` };
  }
}

/**
 * Creates a valid synthetic PCM WAV file buffer.
 */
export function generateSyntheticWav(durationSeconds: number = 3, sampleRate: number = 16000): Buffer {
  const numChannels = 1;
  const bytesPerSample = 2; // 16-bit
  const numSamples = Math.floor(sampleRate * durationSeconds);
  const dataLength = numSamples * bytesPerSample;
  const buffer = Buffer.alloc(44 + dataLength);

  // RIFF header
  buffer.write("RIFF", 0);
  buffer.writeUInt32LE(36 + dataLength, 4);
  buffer.write("WAVE", 8);

  // fmt subchunk
  buffer.write("fmt ", 12);
  buffer.writeUInt32LE(16, 16);
  buffer.writeUInt16LE(1, 20); // PCM
  buffer.writeUInt16LE(numChannels, 22);
  buffer.writeUInt32LE(sampleRate, 24);
  buffer.writeUInt32LE(sampleRate * numChannels * bytesPerSample, 28);
  buffer.writeUInt16LE(numChannels * bytesPerSample, 32);
  buffer.writeUInt16LE(16, 34);

  // data subchunk
  buffer.write("data", 36);
  buffer.writeUInt32LE(dataLength, 40);

  const freq = 440;
  for (let i = 0; i < numSamples; i++) {
    const t = i / sampleRate;
    const sample = Math.sin(2 * Math.PI * freq * t) * 16000;
    buffer.writeInt16LE(Math.floor(sample), 44 + i * 2);
  }

  return buffer;
}

/**
 * Fixture to real audio recording file mapping
 */
export const FIXTURE_AUDIO_MAP: Record<string, string> = {
  "fixture:hindi-call-1": path.resolve(process.cwd(), "tests/fixtures/audio/real_hindi_call.wav"),
  "fixture:english-call-1": path.resolve(process.cwd(), "tests/fixtures/audio/real_english_call.wav"),
  "fixture:hinglish-call-1": path.resolve(process.cwd(), "tests/fixtures/audio/real_hinglish_call.wav"),
  "fixture:poor-audio-1": path.resolve(process.cwd(), "tests/fixtures/audio/real_noisy_call.wav"),
  "fixture:longer-call-1": path.resolve(process.cwd(), "tests/fixtures/audio/real_longer_call.wav"),
  "fixture:fast-call-1": path.resolve(process.cwd(), "tests/fixtures/audio/real_fast_call.wav"),
  "fixture:accent-call-1": path.resolve(process.cwd(), "tests/fixtures/audio/real_accent_call.wav"),
  "fixture:numbers-call-1": path.resolve(process.cwd(), "tests/fixtures/audio/real_numbers_call.wav"),
  "fixture:interrupt-call-1": path.resolve(process.cwd(), "tests/fixtures/audio/real_interrupt_call.wav"),
  "fixture:phone-call-1": path.resolve(process.cwd(), "tests/fixtures/audio/real_phone_call.wav"),
};

export class AsrEngine {
  private static getPythonPath(): string {
    const candidates = [
      path.resolve(process.cwd(), "tools/evolix-ai-worker/.venv/Scripts/python.exe"),
      path.resolve(__dirname, "../../.venv/Scripts/python.exe"),
      "python",
    ];
    for (const c of candidates) {
      if (c === "python" || fs.existsSync(c)) {
        return c;
      }
    }
    return "python";
  }

  private static getTranscribeScriptPath(): string {
    const candidates = [
      path.resolve(process.cwd(), "tools/evolix-ai-worker/src/asr/transcribe.py"),
      path.resolve(__dirname, "transcribe.py"),
    ];
    for (const c of candidates) {
      if (fs.existsSync(c)) {
        return c;
      }
    }
    return path.resolve(__dirname, "transcribe.py");
  }

  /**
   * Transcribes an audio file or buffer using local faster-whisper neural model under strict Zero-Retention Privacy.
   * If a temporary file is created, it is guaranteed to be deleted in a finally block.
   */
  public static async transcribe(
    audioSource: string | Buffer,
    options: AsrTranscriptionOptions = {}
  ): Promise<AsrTranscriptionOutput> {
    let tempFilePath: string | null = null;
    let audioBuffer: Buffer;

    try {
      // 1. Resolve source to buffer
      if (typeof audioSource === "string") {
        if (audioSource.startsWith("fixture:")) {
          const mappedPath = FIXTURE_AUDIO_MAP[audioSource];
          if (!mappedPath || !fs.existsSync(mappedPath)) {
            throw new Error(`Unrecognized or missing audio fixture: '${audioSource}'`);
          }
          audioBuffer = fs.readFileSync(mappedPath);
        } else if (audioSource.startsWith("data:audio/")) {
          const base64Data = audioSource.split(",")[1];
          audioBuffer = Buffer.from(base64Data, "base64");
        } else if (fs.existsSync(audioSource)) {
          audioBuffer = fs.readFileSync(audioSource);
        } else if (audioSource.startsWith("https://")) {
          const ssrfCheck = validateSafeAudioUrl(audioSource);
          if (!ssrfCheck.safe) {
            throw new SsrfSecurityException(ssrfCheck.error || "SSRF blocked");
          }
          const res = await fetch(audioSource);
          if (!res.ok) {
            throw new Error(`Failed to fetch audio stream: HTTP ${res.status}`);
          }
          const arrayBuf = await res.arrayBuffer();
          if (arrayBuf.byteLength > 25 * 1024 * 1024) {
            throw new Error("Audio recording exceeds 25MB safety buffer limit.");
          }
          audioBuffer = Buffer.from(arrayBuf);
        } else {
          throw new Error(`Invalid audio source: '${audioSource}'`);
        }
      } else {
        audioBuffer = audioSource;
      }

      // 2. Validate Container Magic Bytes
      const formatCheck = validateAudioContainer(audioBuffer);
      if (!formatCheck.valid) {
        throw new UnsupportedAudioFormatException(
          `Audio validation failed: ${formatCheck.error || "Unsupported container format"}`
        );
      }

      // 3. Write to temporary file with restricted permissions (0600)
      const tempId = crypto.randomUUID();
      tempFilePath = path.join(os.tmpdir(), `evolix-asr-${tempId}.${formatCheck.format}`);
      fs.writeFileSync(tempFilePath, audioBuffer, { mode: 0o600 });

      // 4. Execute Real Speech-To-Text via faster-whisper Python CLI
      const pythonPath = AsrEngine.getPythonPath();
      const scriptPath = AsrEngine.getTranscribeScriptPath();
      const modelSize = options.modelSize || process.env.WHISPER_MODEL || "small";
      const computeType = process.env.WHISPER_COMPUTE_TYPE || "int8";
      const device = process.env.WHISPER_DEVICE || "cpu";
      const languageHint = options.languageHint && options.languageHint !== "auto" && options.languageHint !== "hinglish"
        ? options.languageHint
        : undefined;

      const args = [
        scriptPath,
        "--audio", tempFilePath,
        "--model", modelSize,
        "--compute-type", computeType,
        "--device", device,
      ];
      if (languageHint) {
        args.push("--language", languageHint);
      }
      if (options.initialPrompt) {
        args.push("--initial-prompt", options.initialPrompt);
      }

      const { stdout, stderr } = await execFileAsync(pythonPath, args, {
        timeout: 180000, // 3-minute timeout
        maxBuffer: 10 * 1024 * 1024,
      });

      if (!stdout || !stdout.trim()) {
        throw new Error(`ASR engine produced empty output. Error log: ${stderr}`);
      }

      const parsedOutput = JSON.parse(stdout.trim());
      if (parsedOutput.error) {
        throw new Error(`ASR engine execution failed: ${parsedOutput.error}`);
      }

      // Neutral, unverified speaker turn estimation (Acoustic diarization disclaimer)
      let currentSpeaker = "Speaker A (Unverified)";
      const attributedSegments = (parsedOutput.segments || []).map((seg: any, idx: number) => {
        // Dialogue turn estimation: Alternate speakers on conversational pause > 0.8s
        if (idx > 0) {
          const prevSeg = parsedOutput.segments[idx - 1];
          if (seg.startSecond - prevSeg.endSecond > 0.8) {
            currentSpeaker = currentSpeaker === "Speaker A (Unverified)" ? "Speaker B (Unverified)" : "Speaker A (Unverified)";
          }
        }
        return {
          speaker: currentSpeaker,
          text: seg.text,
          startSecond: seg.startSecond,
          endSecond: seg.endSecond,
          confidence: seg.confidence,
          language: seg.language,
          noSpeechProb: seg.noSpeechProb,
        };
      });

      return {
        rawText: parsedOutput.rawText,
        detectedLanguage: options.languageHint === "hinglish" ? "hinglish" : parsedOutput.detectedLanguage,
        averageConfidence: parsedOutput.averageConfidence,
        durationSeconds: parsedOutput.durationSeconds,
        segments: attributedSegments,
        uncertaintyFlags: parsedOutput.uncertaintyFlags || [],
        requiresHumanAbstention: parsedOutput.requiresHumanAbstention,
        abstentionReason: parsedOutput.abstentionReason,
        speakerAttributionMethod: "TURN_INTERVAL_ESTIMATION",
        diarizationNotice:
          "Speaker identities are unverified. Acoustic speaker diarization is unperformed; turns are estimated from speech pause intervals (>0.8s).",
        telemetry: parsedOutput.telemetry,
      };
    } finally {
      // 5. Zero-Retention Privacy Enforcement: Strictly overwrite and unlink temporary audio file
      if (tempFilePath && fs.existsSync(tempFilePath)) {
        try {
          const stat = fs.statSync(tempFilePath);
          fs.writeFileSync(tempFilePath, Buffer.alloc(stat.size, 0));
          fs.unlinkSync(tempFilePath);
        } catch {
          // Ignore secondary unlink errors
        }
      }
    }
  }
}
