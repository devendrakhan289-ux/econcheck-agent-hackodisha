"use client";

// Gnani.ai voice controls (Best Use of Gnani.ai track, HackOdisha).
// Voice answering: microphone -> WAV (16 kHz mono, encoded client-side
// because Gnani STT accepts WAV/MP3/OGG/FLAC/AAC/M4A, not WebM) ->
// /api/voice/stt (Gnani Prisma) -> transcript matched to an option.
// Read-aloud: diagnosis text -> /api/voice/tts (Gnani Timbre) -> audio.
// If the server has no GNANI_API_KEY, both buttons are disabled and
// labelled — browser speech APIs are never substituted for Gnani.
import { useEffect, useRef, useState } from "react";

export async function blobToWav16k(blob: Blob): Promise<Blob> {
  const ctx = new AudioContext();
  try {
    const buf = await ctx.decodeAudioData(await blob.arrayBuffer());
    const rate = 16000;
    const len = Math.floor(buf.duration * rate);
    const offline = new OfflineAudioContext(1, len, rate);
    const src = offline.createBufferSource();
    src.buffer = buf;
    src.connect(offline.destination);
    src.start();
    const rendered = await offline.startRendering();
    const samples = rendered.getChannelData(0);
    const wav = new ArrayBuffer(44 + samples.length * 2);
    const v = new DataView(wav);
    const wstr = (o: number, s: string) => {
      for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i));
    };
    wstr(0, "RIFF");
    v.setUint32(4, 36 + samples.length * 2, true);
    wstr(8, "WAVEfmt ");
    v.setUint32(16, 16, true);
    v.setUint16(20, 1, true);
    v.setUint16(22, 1, true);
    v.setUint32(24, rate, true);
    v.setUint32(28, rate * 2, true);
    v.setUint16(32, 2, true);
    v.setUint16(34, 16, true);
    wstr(36, "data");
    v.setUint32(40, samples.length * 2, true);
    for (let i = 0; i < samples.length; i++) {
      const s = Math.max(-1, Math.min(1, samples[i]));
      v.setInt16(44 + i * 2, s * 0x7fff, true);
    }
    return new Blob([wav], { type: "audio/wav" });
  } finally {
    void ctx.close();
  }
}

export function matchOption(transcript: string, options: string[]): number | null {
  const t = transcript.toLowerCase().trim();
  const letter = t.match(/\b(?:option\s*)?([a-d])\b/);
  if (letter && t.length <= 24) return letter[1].charCodeAt(0) - 97;
  let best: number | null = null;
  let bestScore = 0;
  options.forEach((opt, i) => {
    const words = opt.toLowerCase().replace(/[^a-z0-9 ]/g, "").split(/\s+/).filter((w) => w.length > 2);
    const score = words.filter((w) => t.includes(w)).length;
    if (score > bestScore) {
      bestScore = score;
      best = i;
    }
  });
  return bestScore >= 2 ? best : null;
}

export function VoiceAnswerButton({
  options,
  onAnswer,
}: {
  options: string[];
  onAnswer: (idx: number) => void;
}) {
  const [configured, setConfigured] = useState<boolean | null>(null);
  const [recording, setRecording] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);

  useEffect(() => {
    fetch("/api/voice/status")
      .then((r) => r.json())
      .then((d) => setConfigured(Boolean(d.configured)))
      .catch(() => setConfigured(false));
  }, []);

  async function stopAndTranscribe() {
    const rec = recorderRef.current;
    if (!rec) return;
    const done = new Promise<Blob>((resolve) => {
      rec.onstop = () => resolve(new Blob(chunksRef.current, { type: rec.mimeType }));
    });
    rec.stop();
    setRecording(false);
    setBusy(true);
    setNote("Transcribing with Gnani Prisma…");
    try {
      const wav = await blobToWav16k(await done);
      const form = new FormData();
      form.append("audio_file", wav, "answer.wav");
      const res = await fetch("/api/voice/stt", { method: "POST", body: form });
      const data = (await res.json()) as { transcript?: string; error?: string };
      if (!res.ok || data.transcript === undefined) {
        throw new Error(data.error || `STT ${res.status}`);
      }
      const idx = matchOption(data.transcript, options);
      if (idx === null) {
        setNote(
          data.transcript
            ? `Heard: “${data.transcript}” — couldn't match an option. Say “option A/B/C/D” or tap an answer.`
            : "Heard nothing. Try again, or tap an answer."
        );
      } else {
        setNote(`Heard: “${data.transcript}” → option ${String.fromCharCode(65 + idx)}`);
        onAnswer(idx);
      }
    } catch (err) {
      setNote(err instanceof Error ? err.message : "Voice transcription failed.");
    } finally {
      setBusy(false);
    }
  }

  async function toggle() {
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
      setNote("Listening… say your answer (e.g. “option B”), then tap Stop.");
      setTimeout(() => {
        if (recorderRef.current?.state === "recording") void stopAndTranscribe();
      }, 30_000);
    } catch {
      setNote("Microphone permission denied — tap an answer instead.");
    }
  }

  const disabled = configured !== true || busy;
  return (
    <div className="mt-3.5">
      <button
        type="button"
        disabled={disabled}
        onClick={toggle}
        className={
          disabled
            ? "cursor-not-allowed rounded-lg border border-slate-200 bg-slate-50 px-4 py-2 text-sm font-semibold text-slate-400"
            : recording
              ? "rounded-lg bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-700"
              : "rounded-lg border border-teal-300 bg-teal-50 px-4 py-2 text-sm font-semibold text-teal-800 hover:bg-teal-100"
        }
      >
        {configured === null
          ? "🎙 Voice answer (Gnani)…"
          : configured === false
            ? "🎙 Voice answer — requires Gnani API key"
            : recording
              ? "⏹ Stop & transcribe"
              : busy
                ? "Transcribing…"
                : "🎙 Answer by voice (Gnani STT)"}
      </button>
      {configured === false && (
        <span className="ml-2 text-[13px] text-slate-500">
          Voice requires a Gnani API key on the server; tapping an option always works.
        </span>
      )}
      {note && <p className="mt-1.5 text-[13px] text-slate-600">{note}</p>}
    </div>
  );
}

export function ListenButton({ text }: { text: string }) {
  const [configured, setConfigured] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/voice/status")
      .then((r) => r.json())
      .then((d) => setConfigured(Boolean(d.configured)))
      .catch(() => setConfigured(false));
  }, []);

  async function play() {
    setBusy(true);
    setNote(null);
    try {
      const res = await fetch("/api/voice/tts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text }),
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => null)) as { error?: string } | null;
        throw new Error(data?.error || `TTS ${res.status}`);
      }
      const url = URL.createObjectURL(await res.blob());
      const audio = new Audio(url);
      audio.onended = () => URL.revokeObjectURL(url);
      await audio.play();
    } catch (err) {
      setNote(err instanceof Error ? err.message : "Voice playback failed.");
    } finally {
      setBusy(false);
    }
  }

  if (configured === false) {
    return (
      <span className="ml-2 text-[13px] text-slate-500">
        🔊 Read-aloud requires a Gnani API key.
      </span>
    );
  }
  return (
    <>
      <button
        type="button"
        disabled={configured !== true || busy}
        onClick={play}
        className="ml-2 rounded-lg border border-teal-300 bg-teal-50 px-3 py-1.5 text-[13px] font-semibold text-teal-800 hover:bg-teal-100 disabled:cursor-not-allowed disabled:opacity-50"
      >
        {busy ? "Synthesizing (Gnani Timbre)…" : "🔊 Listen to diagnosis (Gnani TTS)"}
      </button>
      {note && <span className="ml-2 text-[13px] text-red-700">{note}</span>}
    </>
  );
}
