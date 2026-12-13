import { ApiError, GoogleGenAI, type Schema } from "@google/genai";
import type { ZodType } from "zod";

/**
 * Model routing copied from the pre-existing Ryze Study Buddy lib/ai.ts
 * (built before HackOdisha), adapted during the hackathon for:
 *  - BYOK keys for BOTH providers from the request body
 *    (server env always takes precedence over BYOK),
 *  - fallback ONLY on 404 / 429 / 5xx; 401/403 (and other 4xx) are hard errors,
 *  - an optional per-call timeout so callers can visibly fall back.
 * Fast: gemini-4-hydrogen -> deepseek-flash -> gemini-3.5-flash
 * Hard: gemini-4-carbon -> deepseek-v4-pro
 * Note: gemini-2.5-flash, deepseek-chat, deepseek-reasoner are retired/404 — never add them.
 */
export const PRIMARY_GEMINI_MODEL = "gemini-4-hydrogen";

export type CallTier = "fast" | "hard";
export type ProviderName = "gemini" | "deepseek";

export interface RouteCandidate {
  provider: ProviderName;
  model: string;
}

export const MODEL_ROUTES: Record<CallTier, readonly RouteCandidate[]> = {
  // Fast structured calls: Summary, Quiz JSON, Study Plan, Grounded Q&A
  fast: [
    { provider: "gemini", model: PRIMARY_GEMINI_MODEL },
    { provider: "deepseek", model: "deepseek-flash" },
    { provider: "gemini", model: "gemini-3.5-flash" },
  ],
  // Hard reasoning/review calls: Quiz quality review, answer cross-check
  hard: [
    { provider: "gemini", model: "gemini-4-carbon" },
    { provider: "deepseek", model: "deepseek-v4-pro" },
  ],
};

export interface AiSuccess<T> {
  ok: true;
  data: T;
  modelUsed: string;
}

export interface AiFailure {
  ok: false;
  status: number;
  error: string;
}

export type AiResult<T> = AiSuccess<T> | AiFailure;

export interface BodyKeys {
  geminiApiKey?: string;
  deepseekApiKey?: string;
  /** Legacy single-key field (Ryze): treated as a Gemini BYOK key. */
  apiKey?: string;
}

export function resolveKeys(bodyKeys?: BodyKeys | string): {
  geminiKey: string | null;
  deepseekKey: string | null;
} {
  const envGemini = process.env.GEMINI_API_KEY?.trim() || null;
  const envDeepSeek = process.env.DEEPSEEK_API_KEY?.trim() || null;
  const byok: BodyKeys =
    typeof bodyKeys === "string" ? { geminiApiKey: bodyKeys } : bodyKeys ?? {};
  const customGemini = (byok.geminiApiKey ?? byok.apiKey)?.trim() || null;
  const customDeepSeek = byok.deepseekApiKey?.trim() || null;

  // Server environment takes precedence; BYOK from the request body is next.
  return {
    geminiKey: envGemini ?? customGemini,
    deepseekKey: envDeepSeek ?? customDeepSeek,
  };
}

function isFallbackStatus(status: number): boolean {
  return status === 404 || status === 429 || (status >= 500 && status <= 599);
}

async function withTimeout<T>(promise: Promise<T>, timeoutMs?: number): Promise<T> {
  if (!timeoutMs || timeoutMs <= 0) return promise;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(
      () => reject(new ProviderHttpError("gemini", "timeout", 504, "AI call timed out")),
      timeoutMs
    );
  });
  try {
    return await Promise.race([promise, timeout]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

class ProviderHttpError extends Error {
  status: number;
  provider: ProviderName;
  model: string;

  constructor(provider: ProviderName, model: string, status: number, message: string) {
    super(message);
    this.provider = provider;
    this.model = model;
    this.status = status;
  }
}

async function callGemini(params: {
  apiKey: string;
  model: string;
  systemInstruction: string;
  prompt: string;
  maxOutputTokens: number;
  jsonMode: boolean;
  responseSchema?: Schema;
}): Promise<string> {
  // Thinking tokens count against maxOutputTokens — use >= 8192 ceiling so JSON never truncates mid-object
  const safeMaxTokens = Math.max(params.maxOutputTokens, 8192);
  const ai = new GoogleGenAI({ apiKey: params.apiKey });

  try {
    const response = await ai.models.generateContent({
      model: params.model,
      contents: params.prompt,
      config: {
        systemInstruction: params.systemInstruction,
        maxOutputTokens: safeMaxTokens,
        temperature: 0.2,
        ...(params.jsonMode
          ? {
              responseMimeType: "application/json",
              ...(params.responseSchema ? { responseSchema: params.responseSchema } : {}),
            }
          : {}),
      },
    });

    const text = response.text?.trim() ?? "";
    if (!text) {
      throw new ProviderHttpError("gemini", params.model, 502, "Empty response text from Gemini");
    }
    return text;
  } catch (err) {
    if (err instanceof ProviderHttpError) throw err;
    if (err instanceof ApiError) {
      throw new ProviderHttpError("gemini", params.model, err.status || 500, "Gemini API call failed");
    }
    const maybeStatus =
      typeof err === "object" && err !== null && "status" in err && typeof err.status === "number"
        ? err.status
        : 500;
    throw new ProviderHttpError("gemini", params.model, maybeStatus, "Gemini request error");
  }
}

async function callDeepSeek(params: {
  apiKey: string;
  model: string;
  systemInstruction: string;
  prompt: string;
  maxOutputTokens: number;
  jsonMode: boolean;
}): Promise<string> {
  // DeepSeek reasoning tokens also count toward max_tokens — use >= 6144 ceiling
  const safeMaxTokens = Math.max(params.maxOutputTokens, 6144);

  const res = await fetch("https://api.deepseek.com/v1/chat/completions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${params.apiKey}`,
    },
    body: JSON.stringify({
      model: params.model,
      temperature: 0.2,
      max_tokens: safeMaxTokens,
      ...(params.jsonMode ? { response_format: { type: "json_object" } } : {}),
      messages: [
        { role: "system", content: params.systemInstruction },
        { role: "user", content: params.prompt },
      ],
    }),
  });

  if (!res.ok) {
    throw new ProviderHttpError("deepseek", params.model, res.status, "DeepSeek API call failed");
  }

  const payload = (await res.json()) as {
    choices?: Array<{ message?: { content?: string | null } }>;
  };
  const text = payload.choices?.[0]?.message?.content?.trim() ?? "";
  if (!text) {
    throw new ProviderHttpError("deepseek", params.model, 502, "Empty response text from DeepSeek");
  }
  return text;
}

function extractJsonString(raw: string): string {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenced) return fenced[1].trim();
  const firstBrace = trimmed.indexOf("{");
  const lastBrace = trimmed.lastIndexOf("}");
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    return trimmed.slice(firstBrace, lastBrace + 1);
  }
  return trimmed;
}

export async function generateText(options: {
  tier?: CallTier;
  systemInstruction: string;
  prompt: string;
  maxOutputTokens?: number;
  bodyKeys?: BodyKeys;
  timeoutMs?: number;
}): Promise<AiResult<string>> {
  const { geminiKey, deepseekKey } = resolveKeys(options.bodyKeys);

  if (!geminiKey && !deepseekKey) {
    return {
      ok: false,
      status: 503,
      error:
        "No AI API key configured. Set GEMINI_API_KEY / DEEPSEEK_API_KEY on the server, or paste your own Gemini/DeepSeek key in Settings (BYOK).",
    };
  }

  const candidates = MODEL_ROUTES[options.tier ?? "fast"].filter((c) =>
    c.provider === "gemini" ? Boolean(geminiKey) : Boolean(deepseekKey)
  );

  let saw429 = false;
  let saw404 = false;
  const deadline = options.timeoutMs ? Date.now() + options.timeoutMs : undefined;
  const remaining = () => (deadline ? Math.max(1, deadline - Date.now()) : undefined);

  for (const candidate of candidates) {
    try {
      const requestedMax = options.maxOutputTokens ?? 4096;
      const text = await withTimeout(
        candidate.provider === "gemini"
          ? callGemini({
              apiKey: geminiKey!,
              model: candidate.model,
              systemInstruction: options.systemInstruction,
              prompt: options.prompt,
              maxOutputTokens: requestedMax,
              jsonMode: false,
            })
          : callDeepSeek({
              apiKey: deepseekKey!,
              model: candidate.model,
              systemInstruction: options.systemInstruction,
              prompt: options.prompt,
              maxOutputTokens: requestedMax,
              jsonMode: false,
            }),
        remaining()
      );

      return {
        ok: true,
        data: text,
        modelUsed: `${candidate.provider}:${candidate.model}`,
      };
    } catch (err) {
      const status = err instanceof ProviderHttpError ? err.status : 500;
      if (status === 401 || status === 403) {
        return {
          ok: false,
          status,
          error:
            "API key missing or rejected (401/403). Please verify your API key in .env.local or Settings.",
        };
      }
      if (!isFallbackStatus(status)) {
        return {
          ok: false,
          status,
          error: `AI provider rejected the request (${status}); not retrying other models.`,
        };
      }
      if (status === 429) saw429 = true;
      if (status === 404) saw404 = true;
      continue;
    }
  }

  if (saw429) {
    return {
      ok: false,
      status: 429,
      error: "Quota hit (429) — wait a minute, or add your own Gemini API key in Settings.",
    };
  }
  if (saw404) {
    return {
      ok: false,
      status: 404,
      error: "Configured AI models are currently unavailable (404). Please check model configuration.",
    };
  }
  return {
    ok: false,
    status: 502,
    error: "AI service temporarily unavailable. Please retry in a moment.",
  };
}

export async function generateJSON<T>(options: {
  tier?: CallTier;
  systemInstruction: string;
  prompt: string;
  zodSchema: ZodType<T>;
  responseSchema?: Schema;
  maxOutputTokens?: number;
  bodyKeys?: BodyKeys;
  timeoutMs?: number;
}): Promise<AiResult<T>> {
  const { geminiKey, deepseekKey } = resolveKeys(options.bodyKeys);

  if (!geminiKey && !deepseekKey) {
    return {
      ok: false,
      status: 503,
      error:
        "No AI API key configured. Set GEMINI_API_KEY / DEEPSEEK_API_KEY on the server, or paste your own Gemini/DeepSeek key in Settings (BYOK).",
    };
  }

  const candidates = MODEL_ROUTES[options.tier ?? "fast"].filter((c) =>
    c.provider === "gemini" ? Boolean(geminiKey) : Boolean(deepseekKey)
  );

  let saw429 = false;
  let saw404 = false;
  let sawParseFailure = false;
  const deadline = options.timeoutMs ? Date.now() + options.timeoutMs : undefined;
  const remaining = () => (deadline ? Math.max(1, deadline - Date.now()) : undefined);

  for (const candidate of candidates) {
    try {
      const requestedMax = options.maxOutputTokens ?? 8192;
      const rawText = await withTimeout(
        candidate.provider === "gemini"
          ? callGemini({
              apiKey: geminiKey!,
              model: candidate.model,
              systemInstruction: options.systemInstruction,
              prompt: options.prompt,
              maxOutputTokens: requestedMax,
              jsonMode: true,
              responseSchema: options.responseSchema,
            })
          : callDeepSeek({
              apiKey: deepseekKey!,
              model: candidate.model,
              systemInstruction: options.systemInstruction,
              prompt: options.prompt,
              maxOutputTokens: requestedMax,
              jsonMode: true,
            }),
        remaining()
      );

      const cleaned = extractJsonString(rawText);
      const parsedJson: unknown = JSON.parse(cleaned);
      const validated = options.zodSchema.safeParse(parsedJson);
      if (!validated.success) {
        sawParseFailure = true;
        // Fall through to next provider/model in routing table if JSON doesn't match schema
        continue;
      }

      return {
        ok: true,
        data: validated.data,
        modelUsed: `${candidate.provider}:${candidate.model}`,
      };
    } catch (err) {
      if (err instanceof SyntaxError) {
        sawParseFailure = true;
        continue;
      }
      const status = err instanceof ProviderHttpError ? err.status : 500;
      if (status === 401 || status === 403) {
        return {
          ok: false,
          status,
          error:
            "API key missing or rejected (401/403). Please verify your API key in .env.local or Settings.",
        };
      }
      if (!isFallbackStatus(status)) {
        return {
          ok: false,
          status,
          error: `AI provider rejected the request (${status}); not retrying other models.`,
        };
      }
      if (status === 429) saw429 = true;
      if (status === 404) saw404 = true;
      continue;
    }
  }

  if (saw429) {
    return {
      ok: false,
      status: 429,
      error: "Quota hit (429) — wait a minute, or add your own Gemini API key in Settings.",
    };
  }
  if (saw404 && !sawParseFailure) {
    return {
      ok: false,
      status: 404,
      error: "Configured AI models are currently unavailable (404). Please check model configuration.",
    };
  }
  return {
    ok: false,
    status: 502,
    error: sawParseFailure
      ? "AI returned an incomplete JSON payload across models. Please click Retry."
      : "AI service temporarily unavailable. Please retry in a moment.",
  };
}
