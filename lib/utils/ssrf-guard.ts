import dns from "dns/promises";
import net from "net";

/**
 * Checks whether an IPv4 address is in a private, loopback, link-local, or cloud metadata range.
 */
export function isPrivateOrReservedIPv4(ip: string): boolean {
  const parts = ip.split(".").map(Number);
  if (parts.length !== 4 || parts.some((p) => isNaN(p) || p < 0 || p > 255)) {
    return true; // Malformed is treated as unsafe
  }

  const [a, b, c, d] = parts;

  // 0.0.0.0/8 (Current network)
  if (a === 0) return true;

  // 10.0.0.0/8 (Private)
  if (a === 10) return true;

  // 127.0.0.0/8 (Loopback)
  if (a === 127) return true;

  // 169.254.0.0/16 (Link-local / Cloud metadata: AWS, GCP 169.254.169.254)
  if (a === 169 && b === 254) return true;

  // 172.16.0.0/12 (Private)
  if (a === 172 && b >= 16 && b <= 31) return true;

  // 192.168.0.0/16 (Private)
  if (a === 192 && b === 168) return true;

  // 100.64.0.0/10 (Carrier-grade NAT)
  if (a === 100 && b >= 64 && b <= 127) return true;

  // 192.0.2.0/24, 198.51.100.0/24, 203.0.113.0/24 (Documentation)
  if (a === 192 && b === 0 && c === 2) return true;
  if (a === 198 && b === 51 && c === 100) return true;
  if (a === 203 && b === 0 && c === 113) return true;

  // 224.0.0.0/4 (Multicast) & 240.0.0.0/4 (Reserved)
  if (a >= 224) return true;

  return false;
}

/**
 * Checks whether an IPv6 address is in a private, loopback, or link-local range.
 */
export function isPrivateOrReservedIPv6(ip: string): boolean {
  const normalized = ip.toLowerCase();

  // Loopback and unspecified
  if (normalized === "::1" || normalized === "::") return true;

  // IPv4-mapped IPv6 (::ffff:127.0.0.1)
  if (normalized.startsWith("::ffff:")) {
    const ipv4Part = normalized.replace("::ffff:", "");
    if (net.isIPv4(ipv4Part)) {
      return isPrivateOrReservedIPv4(ipv4Part);
    }
  }

  // Link-local: fe80::/10
  if (normalized.startsWith("fe8") || normalized.startsWith("fe9") || normalized.startsWith("fea") || normalized.startsWith("feb")) {
    return true;
  }

  // Unique local: fc00::/7 (fc00:: and fd00::)
  if (normalized.startsWith("fc") || normalized.startsWith("fd")) {
    return true;
  }

  return false;
}

export function isPrivateOrReservedIP(ip: string): boolean {
  const version = net.isIP(ip);
  if (version === 4) return isPrivateOrReservedIPv4(ip);
  if (version === 6) return isPrivateOrReservedIPv6(ip);
  return true; // Not a valid IP -> treat as unsafe
}

export interface HealthCheckResult {
  ok: boolean;
  status?: number;
  statusText?: string;
  latencyMs: number;
  ip?: string;
  error?: string;
}

/**
 * Executes an SSRF-safe health check to a specified HTTPS URL.
 * Enforces:
 * 1. Protocol must be HTTPS only.
 * 2. Hostname DNS resolution to ensure destination is not loopback, private RFC1918, or cloud metadata.
 * 3. 3-second hard timeout.
 * 4. Max 64KB payload reading to prevent memory exhaustion.
 * 5. Disallows automatic unverified redirects.
 */
export async function performSafeHealthCheck(targetUrl: string): Promise<HealthCheckResult> {
  const startTime = Date.now();

  let parsed: URL;
  try {
    parsed = new URL(targetUrl);
  } catch {
    return {
      ok: false,
      latencyMs: Date.now() - startTime,
      error: "Invalid target URL format",
    };
  }

  // Strictly enforce HTTPS
  if (parsed.protocol !== "https:") {
    return {
      ok: false,
      latencyMs: Date.now() - startTime,
      error: `Protocol forbidden: '${parsed.protocol}' is not allowed. Only 'https:' is permitted.`,
    };
  }

  const hostname = parsed.hostname;

  // If hostname is directly an IP, verify directly
  if (net.isIP(hostname)) {
    if (isPrivateOrReservedIP(hostname)) {
      return {
        ok: false,
        latencyMs: Date.now() - startTime,
        error: `SSRF Blocked: Target IP ${hostname} is in a private, loopback, or metadata range.`,
      };
    }
  } else {
    // Perform DNS lookup
    try {
      const records = await dns.lookup(hostname, { all: true });
      if (!records || records.length === 0) {
        return {
          ok: false,
          latencyMs: Date.now() - startTime,
          error: `DNS resolution failed for hostname ${hostname}`,
        };
      }

      for (const record of records) {
        if (isPrivateOrReservedIP(record.address)) {
          return {
            ok: false,
            latencyMs: Date.now() - startTime,
            ip: record.address,
            error: `SSRF Blocked: Hostname ${hostname} resolved to restricted IP ${record.address}`,
          };
        }
      }
    } catch (dnsErr: any) {
      return {
        ok: false,
        latencyMs: Date.now() - startTime,
        error: `DNS Lookup error: ${dnsErr?.message || "Unable to resolve host"}`,
      };
    }
  }

  // Perform fetch with strict 3s timeout, redirect manual, max 64KB read
  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 3000);

    const response = await fetch(parsed.toString(), {
      method: "GET",
      signal: controller.signal,
      redirect: "manual",
      headers: {
        "User-Agent": "Evolix-OS-HealthCheck/1.0",
        "Accept": "*/*",
      },
    });

    clearTimeout(timeoutId);
    const latencyMs = Date.now() - startTime;

    // Disallow redirect to unsafe destinations
    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get("location");
      return {
        ok: response.status === 301 || response.status === 302,
        status: response.status,
        statusText: `Redirected to ${location || "unknown"}`,
        latencyMs,
      };
    }

    // Read max 64KB
    if (response.body) {
      const reader = response.body.getReader();
      let totalBytes = 0;
      const MAX_BYTES = 64 * 1024; // 64KB

      while (totalBytes < MAX_BYTES) {
        const { done, value } = await reader.read();
        if (done) break;
        totalBytes += value.length;
      }
      reader.cancel().catch(() => {});
    }

    return {
      ok: response.status >= 200 && response.status < 300,
      status: response.status,
      statusText: response.statusText,
      latencyMs,
    };
  } catch (err: any) {
    const latencyMs = Date.now() - startTime;
    if (err.name === "AbortError") {
      return {
        ok: false,
        latencyMs,
        error: "Health check timed out after 3000ms",
      };
    }
    return {
      ok: false,
      latencyMs,
      error: err.message || "Failed to connect to target URL",
    };
  }
}
