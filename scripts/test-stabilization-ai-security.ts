import assert from "node:assert/strict";
import dns from "node:dns";
import https from "node:https";
import net from "node:net";
import { EventEmitter } from "node:events";
import { PassThrough } from "node:stream";
import { isPrivateOrReservedIP } from "../lib/utils/ssrf-guard";
import { downloadSafeAudio, MAX_AUDIO_BYTES, validateSafeAudioUrl } from "../tools/evolix-ai-worker/src/asr/safe-audio";
import { AsrEngine } from "../tools/evolix-ai-worker/src/asr/engine";

async function main() {
  let checks = 0;
  for (const url of ["http://example.com/a.wav", "https://localhost/a.wav", "https://127.1/a.wav", "https://2130706433/a.wav", "https://0x7f000001/a.wav", "https://[::1]/a.wav", "https://[::ffff:127.0.0.1]/a.wav", "https://[::ffff:7f00:1]/a.wav", "https://[64:ff9b::7f00:1]/a.wav", "https://[2002:7f00:1::]/a.wav", "https://198.18.0.1/a.wav", "https://192.0.0.1/a.wav", "https://user:pass@example.com/a.wav"]) {
    assert.equal(validateSafeAudioUrl(url).safe, false, url); checks++;
  }
  for (const address of ["::", "::1", "::ffff:7f00:1", "::ffff:8.8.8.8", "64:ff9b::a00:1", "2001:db8::1", "2002:a00:1::", "fc00::1", "fe80::1", "198.19.0.1", "192.88.99.1"]) {
    assert.equal(isPrivateOrReservedIP(address), true, address); checks++;
  }
  assert.equal(validateSafeAudioUrl("https://example.com/audio.wav").safe, true); checks++;
  assert.equal(isPrivateOrReservedIP("2606:4700:4700::1111"), false); checks++;
  const originalRequest = https.request;
  const originalLookup = dns.lookup;
  let addresses: Array<{ address: string; family: number }> = [{ address: "8.8.8.8", family: 4 }];
  let mode: "ok" | "redirect" | "large-header" | "large-stream" | "timeout" = "ok";
  let requests = 0;
  let responseCount = 0;
  dns.lookup = ((_host: string, _options: unknown, callback: (error: Error | null, records: typeof addresses) => void) => {
    queueMicrotask(() => callback(null, addresses));
  }) as typeof dns.lookup;
  https.request = ((options: https.RequestOptions, callback: (response: unknown) => void) => {
    requests++;
    assert.equal(options.agent, false, "Do not reuse a socket that bypasses connection-time validation");
    const request = new EventEmitter() as EventEmitter & { end(): void; destroy(): void };
    request.destroy = () => undefined;
    request.end = () => queueMicrotask(() => {
      if (mode === "timeout") { request.emit("timeout"); return; }
      const respond = () => {
        responseCount++;
        const response = Object.assign(new PassThrough(), {
          statusCode: mode === "redirect" ? 302 : 200,
          headers: mode === "redirect" ? { location: "https://127.0.0.1/private" } : mode === "large-header" ? { "content-length": String(MAX_AUDIO_BYTES + 1) } : {},
        });
        callback(response);
        if (!response.destroyed) response.end(mode === "large-stream" ? Buffer.alloc(MAX_AUDIO_BYTES + 1) : Buffer.from("synthetic-audio"));
      };
      if (net.isIP(String(options.hostname))) respond();
      else (options.lookup as Function)(options.hostname, { all: true }, (error: Error | null) => error ? request.emit("error", error) : respond());
    });
    return request;
  }) as typeof https.request;
  try {
    assert.equal((await downloadSafeAudio("https://public.example/audio.wav")).toString(), "synthetic-audio"); checks++;
    addresses = [{ address: "127.0.0.1", family: 4 }];
    const before = responseCount;
    await assert.rejects(() => downloadSafeAudio("https://rebound.example/audio.wav"), /SSRF/i); checks++;
    assert.equal(responseCount, before, "Private DNS results never reach the response stage"); checks++;
    addresses = [{ address: "8.8.8.8", family: 4 }, { address: "10.0.0.1", family: 4 }];
    await assert.rejects(() => downloadSafeAudio("https://mixed.example/audio.wav"), /SSRF/i); checks++;
    addresses = [{ address: "8.8.8.8", family: 4 }];
    mode = "redirect";
    const requestCount = requests;
    await assert.rejects(() => downloadSafeAudio("https://public.example/audio.wav"), /redirect|HTTP 302/i); checks++;
    assert.equal(requests, requestCount + 1, "Redirects must never trigger another request"); checks++;
    mode = "large-header";
    await assert.rejects(() => downloadSafeAudio("https://public.example/audio.wav"), /25MB|size|limit/i); checks++;
    mode = "large-stream";
    await assert.rejects(() => downloadSafeAudio("https://public.example/audio.wav"), /25MB|size|limit/i); checks++;
    mode = "timeout";
    await assert.rejects(() => downloadSafeAudio("https://public.example/audio.wav"), /timeout|timed out/i); checks++;
    await assert.rejects(() => AsrEngine.transcribe("C:/Windows/win.ini"), /source|filesystem|local file/i); checks++;
    await assert.rejects(() => AsrEngine.transcribe(Buffer.alloc(MAX_AUDIO_BYTES + 1)), /25MB|size|limit/i); checks++;
    await assert.rejects(() => AsrEngine.transcribe("data:audio/wav;base64,invalid%%%"), /base64|data URI/i); checks++;
    const fixtureFlag = process.env.ALLOW_AI_TEST_FIXTURES;
    delete process.env.ALLOW_AI_TEST_FIXTURES;
    try { await assert.rejects(() => AsrEngine.transcribe("fixture:english-call-1"), /fixture.*disabled|explicit.*fixture/i); checks++; }
    finally { if (fixtureFlag !== undefined) process.env.ALLOW_AI_TEST_FIXTURES = fixtureFlag; }
  } finally {
    https.request = originalRequest;
    dns.lookup = originalLookup;
  }
  console.log(`AI audio security: ${checks} assertions passed; DNS and HTTPS are mocked, no network/database/model execution.`);
}
main().catch((error) => { console.error(error instanceof Error ? error.message : "AI audio security regression failed"); process.exitCode = 1; });
