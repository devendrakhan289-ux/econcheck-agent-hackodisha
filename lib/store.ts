// Client-side storage (built during HackOdisha): BYOK keys, best score and
// the exportable session JSON. Keys live in localStorage only and are sent
// in the request body to our own API routes; they are never stored server-side.

export const BEST_SCORE_KEY = "econcheck_agent_best";
export const BYOK_GEMINI_KEY = "econcheck_byok_gemini_key";
export const BYOK_DEEPSEEK_KEY = "econcheck_byok_deepseek_key";

export interface ByokKeys {
  geminiApiKey?: string;
  deepseekApiKey?: string;
}

function safeGet(key: string): string {
  try {
    return window.localStorage.getItem(key) ?? "";
  } catch {
    return "";
  }
}

function safeSet(key: string, value: string): void {
  try {
    if (value) window.localStorage.setItem(key, value);
    else window.localStorage.removeItem(key);
  } catch {
    /* private mode — value just isn't stored */
  }
}

export function loadByokKeys(): { geminiApiKey: string; deepseekApiKey: string } {
  if (typeof window === "undefined") return { geminiApiKey: "", deepseekApiKey: "" };
  return {
    geminiApiKey: safeGet(BYOK_GEMINI_KEY),
    deepseekApiKey: safeGet(BYOK_DEEPSEEK_KEY),
  };
}

export function saveByokKeys(keys: { geminiApiKey: string; deepseekApiKey: string }): void {
  safeSet(BYOK_GEMINI_KEY, keys.geminiApiKey.trim());
  safeSet(BYOK_DEEPSEEK_KEY, keys.deepseekApiKey.trim());
}

/** BYOK payload for API request bodies (omits empty keys). */
export function byokPayload(): ByokKeys {
  const { geminiApiKey, deepseekApiKey } = loadByokKeys();
  const payload: ByokKeys = {};
  if (geminiApiKey.trim()) payload.geminiApiKey = geminiApiKey.trim();
  if (deepseekApiKey.trim()) payload.deepseekApiKey = deepseekApiKey.trim();
  return payload;
}

export function loadBestScore(): number {
  if (typeof window === "undefined") return 0;
  return parseInt(safeGet(BEST_SCORE_KEY) || "0", 10) || 0;
}

export function recordBestScore(correct: number): number {
  const best = Math.max(loadBestScore(), correct);
  safeSet(BEST_SCORE_KEY, String(best));
  return best;
}

// ---- Session JSON (student export → teacher import) ----

export interface AnswerRecord {
  questionId: number;
  concept: string;
  question: string;
  choiceIdx: number;
  correct: boolean;
  misconceptionTitle: string;
  diagnosisTitle: string | null;
  diagnosisSource: "llm" | "rule" | null;
  challenged: boolean;
  masteryBefore: number;
  masteryAfter: number;
  generated: boolean;
}

export interface SessionExport {
  app: "econcheck-agent-llm";
  version: 1;
  exportedAt: string;
  goal: string;
  correct: number;
  total: number;
  perConcept: { concept: string; before: number; after: number }[];
  mastery: Record<string, number>;
  records: AnswerRecord[];
  challenges: { questionId: number; concept: string; diagnosisTitle: string | null }[];
  /** True only for the teacher page's clearly-labelled demo sample data. */
  sample?: boolean;
}

export function downloadSession(session: SessionExport): void {
  const blob = new Blob([JSON.stringify(session, null, 2)], {
    type: "application/json",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `econcheck-session-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-")}.json`;
  a.click();
  URL.revokeObjectURL(url);
}
