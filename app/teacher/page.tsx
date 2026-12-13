"use client";

// Teacher misconception heatmap (built during HackOdisha). No backend
// database: students export session JSON from the practice page, the teacher
// pastes/uploads several here, and everything is computed in the browser.
import { useMemo, useState } from "react";
import { CONCEPTS } from "@/lib/questions";
import type { SessionExport } from "@/lib/store";
import { MasteryBars } from "@/components/MasteryPanel";

function parseSessions(text: string): SessionExport[] {
  const parsed: unknown = JSON.parse(text);
  const list = Array.isArray(parsed) ? parsed : [parsed];
  return list.filter(
    (s): s is SessionExport =>
      typeof s === "object" &&
      s !== null &&
      Array.isArray((s as SessionExport).records) &&
      Array.isArray((s as SessionExport).perConcept)
  );
}

// Clearly-labelled demo data — NOT real student sessions.
const SAMPLE_SESSIONS: SessionExport[] = [
  {
    app: "econcheck-agent-llm",
    version: 1,
    exportedAt: "sample",
    goal: "SAMPLE demo session A",
    correct: 7,
    total: 11,
    sample: true,
    perConcept: [
      { concept: "Definition", before: 50, after: 65 },
      { concept: "Purpose", before: 50, after: 65 },
      { concept: "Model", before: 50, after: 35 },
      { concept: "Data", before: 50, after: 80 },
      { concept: "Variables", before: 50, after: 50 },
      { concept: "Process", before: 50, after: 65 },
      { concept: "Traps", before: 50, after: 35 },
    ],
    mastery: { Definition: 65, Purpose: 65, Model: 35, Data: 80, Variables: 50, Process: 65, Traps: 35 },
    records: [
      { questionId: 10, concept: "Traps", question: "sample", choiceIdx: 1, correct: false, misconceptionTitle: "Treating correlation as causation", diagnosisTitle: "Treating correlation as causation", diagnosisSource: "rule", challenged: false, masteryBefore: 50, masteryAfter: 35, generated: false },
      { questionId: 3, concept: "Model", question: "sample", choiceIdx: 0, correct: false, misconceptionTitle: "μ is just a calculation error", diagnosisTitle: "μ is just a calculation error", diagnosisSource: "rule", challenged: true, masteryBefore: 50, masteryAfter: 35, generated: false },
    ],
    challenges: [{ questionId: 3, concept: "Model", diagnosisTitle: "μ is just a calculation error" }],
  },
  {
    app: "econcheck-agent-llm",
    version: 1,
    exportedAt: "sample",
    goal: "SAMPLE demo session B",
    correct: 9,
    total: 11,
    sample: true,
    perConcept: [
      { concept: "Definition", before: 50, after: 65 },
      { concept: "Purpose", before: 50, after: 35 },
      { concept: "Model", before: 50, after: 80 },
      { concept: "Data", before: 50, after: 50 },
      { concept: "Variables", before: 50, after: 80 },
      { concept: "Process", before: 50, after: 65 },
      { concept: "Traps", before: 50, after: 50 },
    ],
    mastery: { Definition: 65, Purpose: 35, Model: 80, Data: 50, Variables: 80, Process: 65, Traps: 50 },
    records: [
      { questionId: 10, concept: "Traps", question: "sample", choiceIdx: 1, correct: false, misconceptionTitle: "Treating correlation as causation", diagnosisTitle: "Treating correlation as causation", diagnosisSource: "llm", challenged: false, masteryBefore: 50, masteryAfter: 35, generated: false },
      { questionId: 2, concept: "Purpose", question: "sample", choiceIdx: 0, correct: false, misconceptionTitle: "Describing the past = analysing structure", diagnosisTitle: "Describing the past = analysing structure", diagnosisSource: "llm", challenged: false, masteryBefore: 50, masteryAfter: 35, generated: false },
    ],
    challenges: [],
  },
  {
    app: "econcheck-agent-llm",
    version: 1,
    exportedAt: "sample",
    goal: "SAMPLE demo session C",
    correct: 6,
    total: 11,
    sample: true,
    perConcept: [
      { concept: "Definition", before: 50, after: 35 },
      { concept: "Purpose", before: 50, after: 65 },
      { concept: "Model", before: 50, after: 50 },
      { concept: "Data", before: 50, after: 35 },
      { concept: "Variables", before: 50, after: 35 },
      { concept: "Process", before: 50, after: 35 },
      { concept: "Traps", before: 50, after: 20 },
    ],
    mastery: { Definition: 35, Purpose: 65, Model: 50, Data: 35, Variables: 35, Process: 35, Traps: 20 },
    records: [
      { questionId: 10, concept: "Traps", question: "sample", choiceIdx: 1, correct: false, misconceptionTitle: "Treating correlation as causation", diagnosisTitle: "Treating correlation as causation", diagnosisSource: "llm", challenged: true, masteryBefore: 50, masteryAfter: 35, generated: false },
      { questionId: 11, concept: "Traps", question: "sample", choiceIdx: 0, correct: false, misconceptionTitle: "Treating correlation as causation", diagnosisTitle: "Treating correlation as causation", diagnosisSource: "llm", challenged: false, masteryBefore: 35, masteryAfter: 20, generated: false },
      { questionId: 6, concept: "Data", question: "sample", choiceIdx: 2, correct: false, misconceptionTitle: "“Multiple objects” means panel", diagnosisTitle: "“Multiple objects” means panel", diagnosisSource: "rule", challenged: false, masteryBefore: 50, masteryAfter: 35, generated: false },
    ],
    challenges: [{ questionId: 10, concept: "Traps", diagnosisTitle: "Treating correlation as causation" }],
  },
];

export default function TeacherPage() {
  const [sessions, setSessions] = useState<SessionExport[]>([]);
  const [paste, setPaste] = useState("");
  const [error, setError] = useState<string | null>(null);
  const hasSample = sessions.some((s) => s.sample);

  function addFromText(text: string) {
    try {
      const parsed = parseSessions(text);
      if (parsed.length === 0) throw new Error("no sessions found");
      setSessions((prev) => [...prev, ...parsed]);
      setError(null);
      setPaste("");
    } catch {
      setError(
        "Could not parse that as session JSON. Export a session from the practice summary screen and paste/upload the file contents."
      );
    }
  }

  async function addFromFiles(files: FileList | null) {
    if (!files) return;
    for (const file of Array.from(files)) {
      addFromText(await file.text());
    }
  }

  const stats = useMemo(() => {
    if (sessions.length === 0) return null;
    const avgRows = CONCEPTS.map((c) => {
      const values = sessions
        .map((s) => s.perConcept.find((p) => p.concept === c.en)?.after ?? s.mastery?.[c.en])
        .filter((v): v is number => typeof v === "number");
      const avg = values.length ? values.reduce((a, b) => a + b, 0) / values.length : 50;
      return { concept: c.en, score: avg, note: `avg of ${values.length}` };
    }).sort((a, b) => a.score - b.score);

    const misconceptionCounts = new Map<string, number>();
    for (const s of sessions)
      for (const r of s.records)
        if (!r.correct)
          misconceptionCounts.set(
            r.misconceptionTitle,
            (misconceptionCounts.get(r.misconceptionTitle) ?? 0) + 1
          );
    const topMisconceptions = [...misconceptionCounts.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5);

    const challengeCounts = new Map<string, number>();
    for (const s of sessions)
      for (const ch of s.challenges) {
        const key = ch.diagnosisTitle ?? `Q${ch.questionId} (${ch.concept})`;
        challengeCounts.set(key, (challengeCounts.get(key) ?? 0) + 1);
      }
    const topChallenged = [...challengeCounts.entries()].sort((a, b) => b[1] - a[1]);

    return { avgRows, topMisconceptions, topChallenged };
  }, [sessions]);

  return (
    <div className="space-y-4">
      <section className="rounded-xl border border-slate-200 bg-white p-6">
        <h2 className="mb-2.5 text-[21px] font-semibold">Teacher misconception heatmap</h2>
        <p className="text-[15px] text-slate-700">
          Students export a session JSON from their practice summary — no accounts, no
          server database. Paste or upload several session files here to see which
          concepts the class is weakest on, which misconceptions keep recurring, and
          which diagnoses students challenge most (your possible-misdiagnosis list).
        </p>
        <label htmlFor="paste" className="mb-1.5 mt-4 block text-sm font-semibold">
          Paste session JSON (one session, or an array of sessions)
        </label>
        <textarea
          id="paste"
          value={paste}
          onChange={(e) => setPaste(e.target.value)}
          rows={5}
          placeholder='{"app":"econcheck-agent-llm","version":1,...}'
          className="w-full rounded-lg border border-slate-300 px-3 py-2.5 font-mono text-[13px]"
        />
        <div className="mt-3 flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => paste.trim() && addFromText(paste)}
            className="rounded-lg bg-indigo-600 px-5 py-2.5 text-[15px] font-semibold text-white hover:bg-indigo-700"
          >
            Add pasted session(s)
          </button>
          <label className="cursor-pointer rounded-lg border border-slate-300 bg-white px-5 py-2.5 text-[15px] font-semibold text-slate-700 hover:bg-slate-50">
            Upload session JSON file(s)
            <input
              type="file"
              accept="application/json,.json"
              multiple
              className="hidden"
              onChange={(e) => void addFromFiles(e.target.files)}
            />
          </label>
          <button
            type="button"
            onClick={() => {
              setSessions((prev) => [...prev, ...SAMPLE_SESSIONS]);
              setError(null);
            }}
            className="rounded-lg border border-amber-300 bg-amber-50 px-5 py-2.5 text-[15px] font-semibold text-amber-900 hover:bg-amber-100"
          >
            Load sample sessions (demo data)
          </button>
          {sessions.length > 0 && (
            <button
              type="button"
              onClick={() => setSessions([])}
              className="rounded-lg border border-slate-300 bg-white px-5 py-2.5 text-[15px] font-semibold text-slate-700 hover:bg-slate-50"
            >
              Clear ({sessions.length} loaded)
            </button>
          )}
        </div>
        {error && (
          <p className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-800">
            {error}
          </p>
        )}
        {hasSample && (
          <p className="mt-3 rounded-lg border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-sm font-semibold text-amber-900">
            ⚠ Sample demo data is included below — these are not real student sessions.
          </p>
        )}
      </section>

      {stats && (
        <div className="grid items-start gap-4 lg:grid-cols-2">
          <section className="rounded-xl border border-slate-200 bg-white p-5">
            <h3 className="text-base font-semibold">
              Average mastery by concept ({sessions.length} session
              {sessions.length === 1 ? "" : "s"}, weakest first)
            </h3>
            <p className="mb-3 mt-1 text-[13px] text-slate-500">
              Heat bars: red &lt; 40, amber 40–69, green ≥ 70. Teach the top rows first.
            </p>
            <MasteryBars rows={stats.avgRows} />
          </section>

          <div className="space-y-4">
            <section className="rounded-xl border border-slate-200 bg-white p-5">
              <h3 className="text-base font-semibold">Top misconceptions (wrong answers)</h3>
              {stats.topMisconceptions.length === 0 ? (
                <p className="mt-2 text-sm text-slate-500">No wrong answers in the loaded sessions.</p>
              ) : (
                <ol className="mt-2 list-decimal space-y-1.5 pl-5 text-[15px]">
                  {stats.topMisconceptions.map(([title, count]) => (
                    <li key={title}>
                      {title} <span className="font-semibold text-red-700">× {count}</span>
                    </li>
                  ))}
                </ol>
              )}
            </section>

            <section className="rounded-xl border border-slate-200 bg-white p-5">
              <h3 className="text-base font-semibold">
                Most-challenged diagnoses (possible misdiagnoses)
              </h3>
              {stats.topChallenged.length === 0 ? (
                <p className="mt-2 text-sm text-slate-500">
                  No student challenged a diagnosis in the loaded sessions.
                </p>
              ) : (
                <ol className="mt-2 list-decimal space-y-1.5 pl-5 text-[15px]">
                  {stats.topChallenged.map(([title, count]) => (
                    <li key={title}>
                      {title} <span className="font-semibold text-amber-700">× {count}</span>
                    </li>
                  ))}
                </ol>
              )}
            </section>
          </div>
        </div>
      )}
    </div>
  );
}
