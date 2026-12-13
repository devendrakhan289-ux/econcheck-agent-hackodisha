"use client";

// BYOK settings (built during HackOdisha): the judge's own Gemini/DeepSeek
// key, stored in localStorage only and sent in the request body to our API
// routes. Server environment keys always take precedence over BYOK.
import { useState } from "react";
import Link from "next/link";
import { loadByokKeys, saveByokKeys } from "@/lib/store";

export default function SettingsPage() {
  const [keys, setKeys] = useState(() =>
    typeof window === "undefined"
      ? { geminiApiKey: "", deepseekApiKey: "" }
      : loadByokKeys()
  );
  const [notice, setNotice] = useState<string | null>(null);

  function handleSave(e: React.FormEvent) {
    e.preventDefault();
    saveByokKeys(keys);
    setNotice(
      keys.geminiApiKey.trim() || keys.deepseekApiKey.trim()
        ? "Your key(s) are saved locally in this browser and will be sent with diagnosis/generation requests."
        : "Keys cleared. The server environment key will be used if configured; otherwise diagnoses fall back to the labelled rule-based version."
    );
  }

  const inputCls =
    "mt-2 w-full rounded-xl border border-slate-300 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 placeholder-slate-400 focus:border-indigo-500 focus:bg-white focus:outline-none";

  return (
    <div className="mx-auto max-w-xl space-y-6">
      <div>
        <Link href="/" className="text-xs font-semibold text-indigo-600 hover:text-indigo-500">
          ← Back to practice
        </Link>
        <h1 className="mt-2 text-2xl font-bold tracking-tight">Settings — bring your own key</h1>
        <p className="mt-1 text-sm text-slate-600">
          Optional. Your keys are stored strictly in this browser’s{" "}
          <code className="rounded bg-slate-200/70 px-1.5 py-0.5 text-xs">localStorage</code>{" "}
          and passed in the request body to this app’s API routes; they are never saved on
          the server. <strong>Server environment keys take precedence</strong> — if the
          deployment has <code className="rounded bg-slate-200/70 px-1.5 py-0.5 text-xs">GEMINI_API_KEY</code> /{" "}
          <code className="rounded bg-slate-200/70 px-1.5 py-0.5 text-xs">DEEPSEEK_API_KEY</code>{" "}
          set, those are used first and your key is only a fallback. With no key at all,
          the app still works: diagnoses visibly fall back to the rule-based version.
        </p>
      </div>

      <form
        onSubmit={handleSave}
        className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6"
      >
        <div>
          <label htmlFor="gemini-key" className="block text-sm font-semibold text-slate-800">
            Gemini API key (optional)
          </label>
          <input
            id="gemini-key"
            type="password"
            value={keys.geminiApiKey}
            onChange={(e) => {
              setKeys((k) => ({ ...k, geminiApiKey: e.target.value }));
              setNotice(null);
            }}
            placeholder="Paste your Gemini API key…"
            autoComplete="off"
            className={inputCls}
          />
        </div>
        <div>
          <label htmlFor="deepseek-key" className="block text-sm font-semibold text-slate-800">
            DeepSeek API key (optional)
          </label>
          <input
            id="deepseek-key"
            type="password"
            value={keys.deepseekApiKey}
            onChange={(e) => {
              setKeys((k) => ({ ...k, deepseekApiKey: e.target.value }));
              setNotice(null);
            }}
            placeholder="Paste your DeepSeek API key…"
            autoComplete="off"
            className={inputCls}
          />
        </div>
        <div className="flex flex-wrap gap-2.5">
          <button
            type="submit"
            className="rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-500"
          >
            Save keys locally
          </button>
          {(keys.geminiApiKey || keys.deepseekApiKey) && (
            <button
              type="button"
              onClick={() => {
                setKeys({ geminiApiKey: "", deepseekApiKey: "" });
                saveByokKeys({ geminiApiKey: "", deepseekApiKey: "" });
                setNotice("Keys cleared from this browser.");
              }}
              className="rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Clear
            </button>
          )}
        </div>
        {notice && (
          <p className="rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-medium text-emerald-800">
            {notice}
          </p>
        )}
      </form>
    </div>
  );
}
