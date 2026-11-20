import https from "https";
import dns from "dns";
import net from "net";
import { isPrivateOrReservedIP } from "../../../../lib/utils/ssrf-guard.js";

export const MAX_AUDIO_BYTES = 25 * 1024 * 1024;
const DOWNLOAD_TIMEOUT_MS = 15_000;

export class SsrfSecurityException extends Error {
  constructor(message: string) { super(message); this.name = "SsrfSecurityException"; }
}

function parseAudioUrl(source: string): URL {
  let url: URL;
  try { url = new URL(source); }
  catch { throw new SsrfSecurityException("Invalid remote audio URL."); }
  if (url.protocol !== "https:" || url.username || url.password) throw new SsrfSecurityException("Only HTTPS audio URLs without embedded credentials are permitted.");
  const hostname = url.hostname.replace(/^\[|\]$/g, "").toLowerCase();
  if (hostname === "localhost" || hostname.endsWith(".localhost") || hostname.endsWith(".local") || (net.isIP(hostname) && isPrivateOrReservedIP(hostname))) {
    throw new SsrfSecurityException("SSRF_BLOCKED: Remote audio target is not a public host.");
  }
  return url;
}

/** DNS names are only syntactically eligible here; the download validates their actual socket lookup. */
export function validateSafeAudioUrl(source: string): { safe: boolean; error?: string } {
  try { parseAudioUrl(source); return { safe: true }; }
  catch (error) { return { safe: false, error: error instanceof Error ? error.message : "Unsafe audio URL." }; }
}

/** One direct TLS request, public connection-time DNS, no redirects, bounded streaming and deadline. */
export async function downloadSafeAudio(source: string): Promise<Buffer> {
  const url = parseAudioUrl(source);
  const hostname = url.hostname.replace(/^\[|\]$/g, "");
  return new Promise<Buffer>((resolve, reject) => {
    let settled = false;
    let response: import("http").IncomingMessage | undefined;
    let chunks: Buffer[] = [];
    let total = 0;
    let request: import("http").ClientRequest | undefined;
    const fail = (error: Error) => {
      if (settled) return;
      settled = true;
      clearTimeout(deadline);
      chunks = [];
      response?.destroy();
      request?.destroy();
      reject(error);
    };
    const deadline = setTimeout(() => fail(new Error("Audio download timed out.")), DOWNLOAD_TIMEOUT_MS);
    const lookup: NonNullable<https.RequestOptions["lookup"]> = (host, options, callback) => {
      dns.lookup(host, { all: true }, (error, records) => {
        if (error || !records?.length) { callback(error || new Error("Audio DNS resolution failed."), "", 4); return; }
        if (records.some((record) => isPrivateOrReservedIP(record.address))) {
          callback(new SsrfSecurityException("SSRF_BLOCKED: Audio DNS resolved to a restricted address."), "", 4);
          return;
        }
        const family = typeof options === "object" ? options.family : options;
        const eligible = family === 4 || family === 6 ? records.filter((record) => record.family === family) : records;
        if (!eligible.length) { callback(new Error("Audio DNS has no eligible public address."), "", 4); return; }
        if (typeof options === "object" && options.all) {
          (callback as unknown as (error: null, records: dns.LookupAddress[]) => void)(null, eligible);
        } else callback(null, eligible[0].address, eligible[0].family);
      });
    };
    try {
      request = https.request({
        protocol: "https:", hostname, port: url.port || 443, path: `${url.pathname}${url.search}`,
        method: "GET", agent: false, lookup, rejectUnauthorized: true, timeout: DOWNLOAD_TIMEOUT_MS,
        headers: { Accept: "audio/*,application/octet-stream" },
      }, (incoming) => {
        response = incoming;
        incoming.on("error", fail);
        incoming.on("aborted", () => fail(new Error("Audio download was interrupted.")));
        const status = incoming.statusCode || 0;
        if (status < 200 || status >= 300) { fail(new Error(`Audio download HTTP ${status}; redirects are not followed.`)); return; }
        const length = incoming.headers["content-length"];
        if (typeof length === "string" && /^\d+$/.test(length) && Number(length) > MAX_AUDIO_BYTES) { fail(new Error("Audio exceeds the 25MB size limit.")); return; }
        incoming.on("data", (chunk: Buffer) => {
          if (settled) return;
          total += chunk.length;
          if (total > MAX_AUDIO_BYTES) { fail(new Error("Audio exceeds the 25MB size limit.")); return; }
          chunks.push(chunk);
        });
        incoming.on("end", () => {
          if (settled) return;
          settled = true;
          clearTimeout(deadline);
          resolve(Buffer.concat(chunks, total));
        });
      });
      request.on("error", fail);
      request.on("timeout", () => fail(new Error("Audio download timed out.")));
      request.end();
    } catch (error) { fail(error instanceof Error ? error : new Error("Audio download failed.")); }
  });
}
