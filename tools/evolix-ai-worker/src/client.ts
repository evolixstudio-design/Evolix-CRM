import { config } from "./config.js";
import { ClaimedJob } from "./types.js";

export class EvolixApiClient {
  private baseUrl: string;
  private workerSecret: string;
  private workerId: string;
  private leaseSeconds: number;

  constructor() {
    this.baseUrl = config.evolixApiUrl;
    this.workerSecret = config.workerSecret;
    this.workerId = config.workerId;
    this.leaseSeconds = config.leaseSeconds;
  }

  private getHeaders(): Record<string, string> {
    return {
      "Content-Type": "application/json",
      Authorization: `Bearer ${this.workerSecret}`,
    };
  }

  public async claimJob(): Promise<ClaimedJob | null> {
    const res = await fetch(`${this.baseUrl}/api/ai/worker/claim`, {
      method: "POST",
      headers: this.getHeaders(),
      body: JSON.stringify({
        workerId: this.workerId,
        leaseSeconds: this.leaseSeconds,
      }),
    });

    if (!res.ok) {
      const err = await res.text().catch(() => "");
      throw new Error(`Claim failed HTTP ${res.status}: ${err}`);
    }

    const json = (await res.json()) as { data?: { job?: ClaimedJob | null } };
    return json.data?.job || null;
  }

  public async sendHeartbeat(jobId: string, leaseToken: string): Promise<boolean> {
    try {
      const res = await fetch(`${this.baseUrl}/api/ai/worker/heartbeat`, {
        method: "POST",
        headers: this.getHeaders(),
        body: JSON.stringify({
          jobId,
          leaseToken,
          leaseSeconds: this.leaseSeconds,
        }),
      });

      return res.ok;
    } catch {
      return false;
    }
  }

  public async completeJob(jobId: string, leaseToken: string, result: Record<string, any>): Promise<void> {
    const res = await fetch(`${this.baseUrl}/api/ai/worker/complete`, {
      method: "POST",
      headers: this.getHeaders(),
      body: JSON.stringify({
        jobId,
        leaseToken,
        result,
      }),
    });

    if (!res.ok) {
      const err = await res.text().catch(() => "");
      throw new Error(`Completion failed HTTP ${res.status}: ${err}`);
    }
  }

  public async failJob(
    jobId: string,
    leaseToken: string,
    errorMessage: string,
    errorCode?: string,
    retryable: boolean = true
  ): Promise<void> {
    const res = await fetch(`${this.baseUrl}/api/ai/worker/fail`, {
      method: "POST",
      headers: this.getHeaders(),
      body: JSON.stringify({
        jobId,
        leaseToken,
        errorMessage,
        errorCode: errorCode || "INFERENCE_ERROR",
        retryable,
      }),
    });

    if (!res.ok) {
      const err = await res.text().catch(() => "");
      console.error(`Failed to report failure HTTP ${res.status}: ${err}`);
    }
  }

  public async checkHealth(): Promise<any> {
    const res = await fetch(`${this.baseUrl}/api/ai/worker/health`, {
      headers: this.getHeaders(),
    });
    if (!res.ok) throw new Error(`Health check failed HTTP ${res.status}`);
    return await res.json();
  }
}

