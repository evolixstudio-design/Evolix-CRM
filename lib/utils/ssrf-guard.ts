import https from "https";
import dns from "dns";
import dnsPromises from "dns/promises";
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

  // 10.0.0.0/8 (Private RFC1918)
  if (a === 10) return true;

  // 127.0.0.0/8 (Loopback)
  if (a === 127) return true;

  // 169.254.0.0/16 (Link-local / Cloud metadata: AWS, GCP 169.254.169.254)
  if (a === 169 && b === 254) return true;

  // 172.16.0.0/12 (Private RFC1918)
  if (a === 172 && b >= 16 && b <= 31) return true;

  // 192.168.0.0/16 (Private RFC1918)
  if (a === 192 && b === 168) return true;

  // IETF protocol assignments, deprecated relay addresses and network benchmarks.
  if (a === 192 && b === 0 && c === 0) return true;
  if (a === 192 && b === 88 && c === 99) return true;
  if (a === 198 && (b === 18 || b === 19)) return true;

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
  if (!net.isIPv6(ip) || ip.includes("%")) return true;
  const normalized = new URL(`https://[${ip}]/`).hostname.slice(1, -1);
  const [first, second] = normalized.split(":").map((part) => parseInt(part || "0", 16));
  // Only ordinary global unicast is eligible; mapped/compatible IPv4, NAT64,
  // local, multicast and other special forms are deliberately not remote targets.
  if (first < 0x2000 || first > 0x3fff) return true;
  if (first === 0x2002 || first === 0x3fff) return true;
  if (first === 0x2001 && (second <= 0x1ff || second === 0xdb8)) return true;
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
 * Executes an SSRF-safe health check to a specified HTTPS URL with connection-time IP verification
 * to prevent DNS rebinding attacks.
 * Enforces:
 * 1. Protocol must be HTTPS only.
 * 2. Pre-flight DNS resolution checking all returned A and AAAA records.
 * 3. Connection-time socket DNS lookup interception (mitigates TOCTOU DNS rebinding).
 * 4. 3-second hard timeout.
 * 5. Max 64KB payload reading to prevent memory exhaustion.
 * 6. Disallows automatic unverified redirects.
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

  // Direct IP verification
  if (net.isIP(hostname)) {
    if (isPrivateOrReservedIP(hostname)) {
      return {
        ok: false,
        latencyMs: Date.now() - startTime,
        error: `SSRF Blocked: Target IP ${hostname} is in a private, loopback, or metadata range.`,
      };
    }
  } else {
    // Pre-flight DNS lookup (Layer 1)
    try {
      const records = await dnsPromises.lookup(hostname, { all: true });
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

  // Connection-Time Interception (Layer 2 - Anti-DNS Rebinding)
  return new Promise<HealthCheckResult>((resolve) => {
    let resolved = false;
    let connectedIp: string | undefined = undefined;

    const timeoutTimer = setTimeout(() => {
      if (!resolved) {
        resolved = true;
        req.destroy();
        resolve({
          ok: false,
          latencyMs: Date.now() - startTime,
          error: "Health check timed out after 3000ms",
        });
      }
    }, 3000);

    const port = parsed.port ? parseInt(parsed.port, 10) : 443;

    const req = https.request(
      {
        protocol: "https:",
        hostname: hostname,
        port: port,
        path: parsed.pathname + parsed.search,
        method: "GET",
        servername: hostname, // Ensure TLS SNI validation passes against domain
        headers: {
          "User-Agent": "Evolix-OS-HealthCheck/1.0",
          "Accept": "*/*",
          "Host": hostname,
        },
        lookup: (lookupHost, options, cb) => {
          // Connection-time socket lookup verification
          dns.lookup(lookupHost, options as any, (err, address, family) => {
            if (err) return (cb as any)(err, address, family);

            const addresses = Array.isArray(address)
              ? address.map((a: any) => (typeof a === "string" ? a : a.address))
              : [address];

            for (const addr of addresses) {
              if (typeof addr === "string") {
                connectedIp = addr;
                if (isPrivateOrReservedIP(addr)) {
                  const ssrfErr = new Error(
                    `SSRF Blocked: Hostname ${lookupHost} resolved to restricted IP ${addr} (DNS Rebinding Prevention)`
                  );
                  return (cb as any)(ssrfErr, addr, family);
                }
              }
            }

            return (cb as any)(null, address, family);
          });
        },
      },
      (res) => {
        clearTimeout(timeoutTimer);
        const latencyMs = Date.now() - startTime;
        const statusCode = res.statusCode || 0;

        // Disallow automated unverified redirects
        if (statusCode >= 300 && statusCode < 400) {
          const location = res.headers["location"] || "unknown";
          res.resume(); // Discard body
          if (!resolved) {
            resolved = true;
            resolve({
              ok: statusCode === 301 || statusCode === 302,
              status: statusCode,
              statusText: `Redirected to ${location}`,
              latencyMs,
              ip: connectedIp,
            });
          }
          return;
        }

        // Read up to 64KB
        let bytesRead = 0;
        const MAX_BYTES = 64 * 1024;

        res.on("data", (chunk: Buffer) => {
          bytesRead += chunk.length;
          if (bytesRead > MAX_BYTES) {
            res.destroy(); // Abort reading excess payload
          }
        });

        res.on("end", () => {
          if (!resolved) {
            resolved = true;
            resolve({
              ok: statusCode >= 200 && statusCode < 300,
              status: statusCode,
              statusText: res.statusMessage,
              latencyMs,
              ip: connectedIp,
            });
          }
        });

        res.on("error", (readErr) => {
          if (!resolved) {
            resolved = true;
            resolve({
              ok: false,
              latencyMs: Date.now() - startTime,
              ip: connectedIp,
              error: readErr.message,
            });
          }
        });
      }
    );

    req.on("error", (reqErr: any) => {
      clearTimeout(timeoutTimer);
      if (!resolved) {
        resolved = true;
        resolve({
          ok: false,
          latencyMs: Date.now() - startTime,
          ip: connectedIp,
          error: reqErr.message || "Failed to connect to target URL",
        });
      }
    });

    req.end();
  });
}
