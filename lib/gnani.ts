// Gnani.ai voice layer (added during HackOdisha for the Best Use of
// Gnani.ai track). Server-side only: the key never reaches the browser.
// API verified against docs.gnani.ai (2026-12-12):
//   STT  POST https://api.vachana.ai/stt/v3            (multipart, Prisma)
//   TTS  POST https://api.vachana.ai/api/v1/tts/inference (JSON, Timbre)
//   Auth header: X-API-Key-ID. Languages are Indian languages + en-IN;
//   there is no Chinese, so voice runs in English (en-IN).
// Without GNANI_API_KEY the voice endpoints report "not configured" and
// the UI disables the buttons with a label — no browser speech APIs are
// used as a substitute, ever.

const BASE = process.env.GNANI_BASE_URL || "https://api.vachana.ai";

export function gnaniConfigured(): boolean {
  return Boolean(process.env.GNANI_API_KEY?.trim());
}

function headers(): Record<string, string> {
  return { "X-API-Key-ID": process.env.GNANI_API_KEY!.trim() };
}

export async function gnaniSTT(
  audio: Blob,
  filename: string
): Promise<{ transcript: string; model?: string }> {
  const form = new FormData();
  form.append("audio_file", audio, filename);
  form.append("language_code", "en-IN");
  form.append("model", "prisma-v3.0");
  form.append("format", "transcribe");
  const res = await fetch(`${BASE}/stt/v3`, {
    method: "POST",
    headers: headers(),
    body: form,
    signal: AbortSignal.timeout(30_000),
  });
  const data = (await res.json().catch(() => null)) as {
    success?: boolean;
    transcript?: string;
    output?: { transcript?: string };
    model?: string;
    error?: { message?: string };
  } | null;
  if (!res.ok || !data || data.success === false) {
    throw new Error(
      `Gnani STT failed (${res.status}): ${data?.error?.message ?? "unknown error"}`
    );
  }
  return {
    transcript: (data.transcript ?? data.output?.transcript ?? "").trim(),
    model: data.model,
  };
}

export async function gnaniTTS(
  text: string
): Promise<{ audio: ArrayBuffer; contentType: string }> {
  const res = await fetch(`${BASE}/api/v1/tts/inference`, {
    method: "POST",
    headers: { ...headers(), "Content-Type": "application/json" },
    body: JSON.stringify({
      text: text.slice(0, 2048),
      model: "timbre-v3.0",
      voice: "Shivani",
      language: "en-IN",
      audio_config: { container: "mp3", sample_rate: 24000, bitrate: "64k" },
    }),
    signal: AbortSignal.timeout(30_000),
  });
  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    throw new Error(`Gnani TTS failed (${res.status}): ${detail.slice(0, 200)}`);
  }
  return {
    audio: await res.arrayBuffer(),
    contentType: res.headers.get("content-type") || "audio/mpeg",
  };
}

/**
 * Gnani Evon LLM (evon-v3.5), verified against docs.gnani.ai 2026-12-13:
 * POST https://api.vachana.ai/v1/chat/completions, OpenAI-compatible,
 * same Gnani API key via X-API-Key-ID, response_format json_object and
 * reasoning_effort "none" supported. Used for PS2 claim field extraction.
 */
export async function gnaniEvonJSON<T>(params: {
  system: string;
  user: string;
}): Promise<T> {
  const res = await fetch(`${BASE}/v1/chat/completions`, {
    method: "POST",
    headers: { ...headers(), "Content-Type": "application/json" },
    body: JSON.stringify({
      model: "evon-v3.5",
      temperature: 0.1,
      reasoning_effort: "none",
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: params.system },
        { role: "user", content: params.user },
      ],
    }),
    signal: AbortSignal.timeout(45_000),
  });
  const data = (await res.json().catch(() => null)) as {
    choices?: Array<{ message?: { content?: string | null } }>;
    error?: { message?: string } | string;
  } | null;
  if (!res.ok || !data) {
    const msg =
      typeof data?.error === "string" ? data.error : data?.error?.message;
    throw new Error(`Gnani Evon failed (${res.status}): ${msg ?? "unknown error"}`);
  }
  const text = data.choices?.[0]?.message?.content?.trim() ?? "";
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start === -1 || end <= start) throw new Error("Gnani Evon returned no JSON object");
  return JSON.parse(text.slice(start, end + 1)) as T;
}
