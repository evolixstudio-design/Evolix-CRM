import { config } from "./config.js";

export class OllamaClient {
  private baseUrl: string;
  private model: string;
  private timeoutMs: number;

  constructor(customBaseUrl?: string, customModel?: string) {
    this.baseUrl = (customBaseUrl || config.ollamaBaseUrl).replace(/\/$/, "");
    this.model = customModel || config.ollamaModel;
    this.timeoutMs = Math.max(config.requestTimeoutSeconds * 1000, 300000); // 5-minute timeout for deep speech analysis
  }

  /**
   * Verifies connectivity to the local Ollama daemon and checks whether the configured model exists.
   */
  public async verifyModel(): Promise<{ ok: boolean; models: string[]; message?: string }> {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 10000);

      const res = await fetch(`${this.baseUrl}/api/tags`, {
        signal: controller.signal,
      });
      clearTimeout(timer);

      if (!res.ok) {
        return {
          ok: false,
          models: [],
          message: `Ollama returned HTTP ${res.status}: ${res.statusText}`,
        };
      }

      const data = (await res.json()) as { models?: Array<{ name: string }> };
      const modelNames = (data.models || []).map((m) => m.name);

      const hasModel = modelNames.some(
        (name) => name === this.model || name.startsWith(`${this.model}:`)
      );

      if (!hasModel) {
        return {
          ok: false,
          models: modelNames,
          message: `Model '${this.model}' is not installed in Ollama. Available models: ${modelNames.join(", ") || "none"}`,
        };
      }

      return { ok: true, models: modelNames };
    } catch (err: any) {
      return {
        ok: false,
        models: [],
        message: `Failed to connect to Ollama at ${this.baseUrl}: ${err.message}`,
      };
    }
  }

  /**
   * Sends a structured chat completion request to Ollama with strict JSON enforcement.
   * Uses Ollama's /api/chat endpoint with num_ctx: 8192 for full context preservation.
   */
  public async generateStructuredChat(
    systemPrompt: string,
    userPrompt: string
  ): Promise<{ success: boolean; data?: any; error?: string }> {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), this.timeoutMs);

      const combinedPrompt = `${systemPrompt}\n\nCRITICAL: Respond ONLY with a valid, well-formed JSON object matching the requested schema. No code fences, no preamble, no markdown.\n\n${userPrompt}`;

      const res = await fetch(`${this.baseUrl}/api/generate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({
          model: this.model,
          prompt: combinedPrompt,
          stream: false,
          format: "json",
          options: {
            num_ctx: 8192,
            temperature: 0.0,
          },
        }),
      });

      clearTimeout(timer);

      if (!res.ok) {
        const errorText = await res.text().catch(() => "");
        return {
          success: false,
          error: `Ollama error HTTP ${res.status}: ${errorText || res.statusText}`,
        };
      }

      const json = (await res.json()) as {
        response?: string;
        thinking?: string;
        message?: { content?: string; thinking?: string };
      };
      let rawContent = (json.response || json.message?.content || "").trim();

      // Defensive fallback if content is empty: check if thinking contains a complete, valid JSON object
      if (!rawContent && (json.thinking || json.message?.thinking)) {
        const thinking = json.thinking || json.message?.thinking || "";
        const match = thinking.match(/\{[\s\S]*\}/);
        if (match) {
          rawContent = match[0];
        }
      }

      if (!rawContent) {
        return { success: false, error: "Empty response content from Ollama model." };
      }

      // If wrapped in markdown code fence, strip it
      if (rawContent.startsWith("```")) {
        rawContent = rawContent.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "").trim();
      }

      try {
        const parsed = JSON.parse(rawContent);
        return { success: true, data: parsed };
      } catch (parseErr: any) {
        // Attempt regex extraction for balanced json
        const match = rawContent.match(/\{[\s\S]*\}/);
        if (match) {
          try {
            const parsed = JSON.parse(match[0]);
            return { success: true, data: parsed };
          } catch {}
        }
        return {
          success: false,
          error: `Failed to parse model output as JSON: ${parseErr.message}. Output was: ${rawContent.slice(0, 300)}`,
        };
      }
    } catch (err: any) {
      if (err.name === "AbortError") {
        return {
          success: false,
          error: `Inference timed out after ${this.timeoutMs / 1000} seconds.`,
        };
      }
      return {
        success: false,
        error: `Ollama network request failed: ${err.message}`,
      };
    }
  }
}
