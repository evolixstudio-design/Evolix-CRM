/** Consume actual UTF-8 stream bytes within a trusted limit; length headers are only an early rejection hint. */
export async function readBoundedJson(message: Request | Response, maximumBytes: number): Promise<unknown> {
  if (!Number.isSafeInteger(maximumBytes) || maximumBytes <= 0) throw new Error("Invalid JSON byte limit.");
  const bytes = new Uint8Array(maximumBytes);
  let reader: ReadableStreamDefaultReader<Uint8Array> | undefined;
  let length = 0;
  try {
    if (Number(message.headers.get("content-length") || 0) > maximumBytes) {
      await message.body?.cancel();
      throw new Error();
    }
    reader = message.body?.getReader();
    if (!reader) throw new Error();
    for (;;) {
      const chunk = await reader.read();
      if (chunk.done) break;
      if (length + chunk.value.byteLength > maximumBytes) {
        await reader.cancel();
        throw new Error();
      }
      bytes.set(chunk.value, length);
      length += chunk.value.byteLength;
    }
    return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes.subarray(0, length)));
  } catch {
    // JSON/decoder/stream errors may contain submitted material; never propagate their messages.
    throw new Error("Expected valid JSON within the permitted byte limit.");
  } finally {
    bytes.fill(0);
    reader?.releaseLock();
  }
}
