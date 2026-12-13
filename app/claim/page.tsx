"use client";

// Gnani PS2 (Best Use of Gnani.ai): voice-first motor insurance claim
// intake after a road accident. Caller narrates by voice -> Gnani Prisma
// STT -> Gnani Evon evon-v3.5 extracts 7 fields -> missing fields are
// asked one by one -> caller can correct by voice -> Gnani Timbre TTS
// reads the confirmation back. Injuries pause intake with a 112 prompt.
// Synthetic demo data only; no payout is ever promised. Without a server
// Gnani key, voice is disabled+labelled and extraction visibly falls back
// to rules — browser speech APIs are never substituted.
import { useEffect, useRef, useState } from "react";
import { blobToWav16k } from "@/components/VoiceControls";
import {
  CLAIM_FIELD_LABELS,
  EMPTY_CLAIM,
  type ClaimFields,
} from "@/lib/claim";

const SAMPLE =
  "I had an accident today at 9:30 am near MG Road in Bengaluru. My policy number is POL-2026-8841 and my car plate is KA 05 MN 4321. Another car hit me from behind, the rear bumper and one tail light are broken. Nobody was hurt.";

interface ExtractResult {
  fields: ClaimFields;
  missing: (keyof ClaimFields)[];
  emergency: boolean;
  engine: string;
  note: string | null;
  nextQuestion: string;
  complete: boolean;
}

export default function ClaimPage() {
  const [configured, setConfigured] = useState<boolean | null>(null);
  const [fields, setFields] = useState<ClaimFields>(EMPTY_CLAIM);
  const [missing, setMissing] = useState<(keyof ClaimFields)[]>(
    Object.keys(CLAIM_FIELD_LABELS) as (keyof ClaimFields)[]
  );
  const [emergency, setEmergency] = useState(false);
  const [engine, setEngine] = useState<string | null>(null);
  const [prompt, setPrompt] = useState(
    "Tell me what happened, in your own words. I will ask for anything missing."
  );
  const [transcript, setTranscript] = useState("");
  const [typed, setTyped] = useState("");
  const [recording, setRecording] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmed, setConfirmed] = useState(false);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);

  useEffect(() => {
    fetch("/api/voice/status")
      .then((r) => r.json())
      .then((d) => setConfigured(Boolean(d.configured)))
      .catch(() => setConfigured(false));
  }, []);

  async function extract(text: string) {
    setBusy(true);
    setError(null);
    setTranscript(text);
    try {
      const res = await fetch("/api/claim/extract", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ transcript: text, current: fields }),
      });
      const data = (await res.json()) as ExtractResult & { error?: string };
      if (!res.ok) throw new Error(data.error || `Extract ${res.status}`);
      setFields(data.fields);
      setMissing(data.missing);
      setEmergency(data.emergency);
      setEngine(data.note ? `${data.engine} — ${data.note}` : data.engine);
      setPrompt(data.nextQuestion);
      setConfirmed(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Extraction failed.");
    } finally {
      setBusy(false);
    }
  }

  async function speak(text: string) {
    if (configured !== true) return;
    try {
      const res = await fetch("/api/voice/tts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: text.slice(0, 2048) }),
      });
      if (!res.ok) return;
      const url = URL.createObjectURL(await res.blob());
      const audio = new Audio(url);
      audio.onended = () => URL.revokeObjectURL(url);
      await audio.play();
    } catch {
      /* spoken confirmation is best-effort; text is always shown */
    }
  }

  async function stopAndTranscribe() {
    const rec = recorderRef.current;
    if (!rec) return;
    const done = new Promise<Blob>((resolve) => {
      rec.onstop = () => resolve(new Blob(chunksRef.current, { type: rec.mimeType }));
    });
    rec.stop();
    setRecording(false);
    setBusy(true);
    setPrompt("Transcribing with Gnani Prisma…");
    try {
      const wav = await blobToWav16k(await done);
      const form = new FormData();
      form.append("audio_file", wav, "claim.wav");
      const res = await fetch("/api/voice/stt", { method: "POST", body: form });
      const data = (await res.json()) as { transcript?: string; error?: string };
      if (!res.ok || !data.transcript) throw new Error(data.error || "Heard nothing — try again.");
      setBusy(false);
      await extract(data.transcript);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Transcription failed.");
      setBusy(false);
    }
  }

  async function toggleRecord() {
    if (recording) {
      void stopAndTranscribe();
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const rec = new MediaRecorder(stream);
      chunksRef.current = [];
      rec.ondataavailable = (e) => chunksRef.current.push(e.data);
      rec.onstop = () => stream.getTracks().forEach((t) => t.stop());
      recorderRef.current = rec;
      rec.start();
      setRecording(true);
      setError(null);
      setPrompt("Listening… narrate the accident, then tap Stop. (Max 30 seconds.)");
      setTimeout(() => {
        if (recorderRef.current?.state === "recording") void stopAndTranscribe();
      }, 30_000);
    } catch {
      setError("Microphone permission denied — type your account instead.");
    }
  }

  const complete = missing.length === 0 && !emergency && engine !== null;

  return (
    <main className="mx-auto max-w-[880px]">
      <h1 className="text-2xl font-bold tracking-tight">
        Voice Claim Intake <span className="text-slate-400">· Gnani PS2</span>
      </h1>
      <p className="mt-1 text-[15px] text-slate-600">
        After a road accident, narrate what happened by voice. Gnani Prisma
        transcribes, Gnani Evon extracts the claim fields, and Gnani Timbre
        reads the confirmation back. Demo with synthetic data — this never
        promises a payout.
      </p>

      {configured === false && (
        <p className="mt-3 rounded-lg border border-amber-300 bg-amber-50 px-4 py-2.5 text-sm text-amber-900">
          Voice requires a Gnani API key on the server (GNANI_API_KEY not
          set). You can still type an account below; extraction then uses a
          clearly labelled rule-based fallback, not Evon.
        </p>
      )}
      {emergency && (
        <p className="mt-3 rounded-lg border border-red-300 bg-red-50 px-4 py-3 text-[15px] font-semibold text-red-800">
          🚨 Someone may be injured. Call 112 now and get medical help first.
          Claim intake is paused until everyone is safe.
        </p>
      )}

      <section className="mt-4 rounded-xl border border-slate-200 bg-white p-4">
        <p className="text-[15px] font-medium text-slate-800">{prompt}</p>
        {transcript && (
          <p className="mt-1.5 text-[13px] text-slate-500">Heard: “{transcript}”</p>
        )}
        <div className="mt-3 flex flex-wrap gap-2">
          <button
            type="button"
            disabled={configured !== true || busy}
            onClick={toggleRecord}
            className={
              configured !== true || busy
                ? "cursor-not-allowed rounded-lg border border-slate-200 bg-slate-50 px-4 py-2 text-sm font-semibold text-slate-400"
                : recording
                  ? "rounded-lg bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-700"
                  : "rounded-lg border border-teal-300 bg-teal-50 px-4 py-2 text-sm font-semibold text-teal-800 hover:bg-teal-100"
            }
          >
            {configured === false
              ? "🎙 Voice — requires Gnani API key"
              : recording
                ? "⏹ Stop & transcribe"
                : busy
                  ? "Working…"
                  : "🎙 Narrate by voice (Gnani STT)"}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void extract(SAMPLE)}
            className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:border-indigo-300 hover:text-indigo-700 disabled:opacity-50"
          >
            Try synthetic sample account
          </button>
          {complete && !confirmed && (
            <>
              <button
                type="button"
                disabled={configured !== true}
                onClick={() => void speak(prompt)}
                className="rounded-lg border border-teal-300 bg-teal-50 px-4 py-2 text-sm font-semibold text-teal-800 hover:bg-teal-100 disabled:cursor-not-allowed disabled:opacity-50"
              >
                🔊 Hear confirmation (Gnani TTS)
              </button>
              <button
                type="button"
                onClick={() => setConfirmed(true)}
                className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700"
              >
                ✓ Correct — record claim
              </button>
            </>
          )}
        </div>
        <div className="mt-3 flex gap-2">
          <input
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            placeholder="…or type / correct here, e.g. “The plate is KA 05 MN 4321, not 4231”"
            className="min-w-0 flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
          <button
            type="button"
            disabled={busy || !typed.trim()}
            onClick={() => {
              const text = typed.trim();
              setTyped("");
              void extract(text);
            }}
            className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:border-indigo-300 hover:text-indigo-700 disabled:opacity-50"
          >
            Send
          </button>
        </div>
        {error && <p className="mt-2 text-sm text-red-700">{error}</p>}
        {confirmed && (
          <p className="mt-2 text-sm font-semibold text-emerald-700">
            Claim intake recorded (synthetic demo). A human adjuster would
            review next — no payout is promised here.
          </p>
        )}
      </section>

      <section className="mt-4 rounded-xl border border-slate-200 bg-white p-4">
        <h2 className="text-sm font-bold uppercase tracking-wide text-slate-500">
          Claim fields {engine && <span className="normal-case text-slate-400">· extracted by {engine}</span>}
        </h2>
        <dl className="mt-2 grid gap-2 sm:grid-cols-2">
          {(Object.keys(CLAIM_FIELD_LABELS) as (keyof ClaimFields)[]).map((k) => (
            <div
              key={k}
              className={
                fields[k]
                  ? "rounded-lg bg-emerald-50 px-3 py-2"
                  : "rounded-lg bg-slate-50 px-3 py-2"
              }
            >
              <dt className="text-[12px] font-semibold uppercase tracking-wide text-slate-500">
                {CLAIM_FIELD_LABELS[k]}
              </dt>
              <dd className="text-[15px] text-slate-800">
                {fields[k] ?? <span className="text-slate-400">missing — will ask</span>}
              </dd>
            </div>
          ))}
        </dl>
      </section>
    </main>
  );
}
