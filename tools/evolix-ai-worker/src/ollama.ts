import { config } from "./config.js";

export class OllamaClient {
  private baseUrl: string;
  private model: string;
  private timeoutMs: number;

  constructor() {
    this.baseUrl = config.ollamaBaseUrl;
    this.model = config.ollamaModel;
    this.timeoutMs = config.requestTimeoutSeconds * 1000;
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
   * Sends a structured completion request to Ollama with strict JSON enforcement.
   * Handles reasoning models (e.g. Qwen 2.5/3.5, DeepSeek) where JSON might be in content, thinking, or generated text.
   */
  public async generateStructuredChat(
    systemPrompt: string,
    userPrompt: string
  ): Promise<{ success: boolean; data?: any; error?: string }> {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), this.timeoutMs);

      // We use /api/generate with system + prompt for maximum cross-model JSON reliability
      const combinedPrompt = `${systemPrompt}\n\nTask:\n${userPrompt}\n\nRespond strictly with valid JSON.`;

      const res = await fetch(`${this.baseUrl}/api/generate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({
          model: this.model,
          prompt: combinedPrompt,
          system: systemPrompt,
          stream: false,
          format: "json",
          options: {
            temperature: 0.2, // Low temperature for high factual consistency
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

      const json = (await res.json()) as { response?: string; message?: { content?: string; thinking?: string } };
      let rawContent = (json.response || json.message?.content || "").trim();

      // Fallback for reasoning models that put output in thinking
      if (!rawContent && json.message?.thinking) {
        const match = json.message.thinking.match(/\{[\s\S]*\}/);
        if (match) rawContent = match[0].trim();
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
        // Attempt regex extraction if there are conversational wrappers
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
          error: `Inference timed out after ${config.requestTimeoutSeconds} seconds.`,
        };
      }
      return {
        success: false,
        error: `Ollama network request failed: ${err.message}`,
      };
    }
  }
}
