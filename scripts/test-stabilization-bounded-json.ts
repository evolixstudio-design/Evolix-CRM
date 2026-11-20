import assert from "node:assert/strict";
import { readBoundedJson } from "../lib/http/read-bounded-json";
import { readBoundedNativeBackupJson } from "../lib/services/native-backup.service";

async function main() {
  const encoder = new TextEncoder();
  const limit = 128 * 1024;
  const value = { synthetic: "हिन्दी é 🙂" };
  const encoded = encoder.encode(JSON.stringify(value));
  const unicodeStream = new ReadableStream<Uint8Array>({ start(controller) {
    // Split inside multi-byte code points to prove the boundary counts bytes without corrupting Unicode.
    for (const byte of encoded) controller.enqueue(Uint8Array.of(byte));
    controller.close();
  } });
  assert.deepEqual(await readBoundedJson(new Response(unicodeStream), encoded.byteLength), value);
  assert.equal(readBoundedNativeBackupJson, readBoundedJson, "Native backup compatibility export must remain the shared helper");
  let cancelled = false;
  let index = 0;
  const chunks = [encoder.encode('{"synthetic":"'), new Uint8Array(limit).fill(120), encoder.encode('"}')];
  const oversized = new ReadableStream<Uint8Array>({
    pull(controller) { if (index < chunks.length) controller.enqueue(chunks[index++]); else controller.close(); },
    cancel() { cancelled = true; },
  });
  await assert.rejects(() => readBoundedJson(new Response(oversized), limit), /permitted byte limit/);
  assert(cancelled, "Overflow cancels the stream instead of continuing to buffer it");
  const multibyteOversize = JSON.stringify({ synthetic: "é".repeat(limit / 2) });
  assert(multibyteOversize.length < limit && encoder.encode(multibyteOversize).length > limit);
  await assert.rejects(() => readBoundedJson(new Request("https://app.example.invalid/secret", {
    method: "PUT", headers: { "content-length": "1" }, body: multibyteOversize,
  }), limit), /permitted byte limit/);
  await assert.rejects(() => readBoundedJson(new Response(multibyteOversize), limit), /permitted byte limit/);
  const marker = "SYNTHETIC_INPUT_MUST_NOT_APPEAR_IN_ERRORS";
  for (const response of [new Response(`{ invalid ${marker}`), new Response(Uint8Array.of(255)), new Response(null)]) {
    await assert.rejects(() => readBoundedJson(response, limit), (error: unknown) =>
      error instanceof Error && error.message === "Expected valid JSON within the permitted byte limit." && !error.message.includes(marker));
  }
  const exact = encoder.encode(JSON.stringify({ synthetic: "x".repeat(limit - 16) }));
  assert.deepEqual(await readBoundedJson(new Response(exact), exact.byteLength), JSON.parse(new TextDecoder().decode(exact)));
  await assert.rejects(() => readBoundedJson(new Response(exact), exact.byteLength - 1), /permitted byte limit/);
  console.log("PASS: shared bounded JSON helper, Unicode byte boundaries, chunk overflow cancellation, absent/spoofed length headers and sanitized invalid input. No input values, database or provider calls logged.");
}

main().catch(() => { console.error("Bounded JSON regression failed; submitted values are intentionally omitted."); process.exitCode = 1; });
