// Mastery bars, shared by the student practice screen and the teacher
// heatmap (built during HackOdisha, mirroring the prototype's panel).
import { CONCEPTS } from "@/lib/questions";

export interface MasteryRow {
  concept: string;
  score: number;
  /** Optional "before" score; when set, a (+/-n) delta is shown. */
  before?: number;
  note?: string;
}

function barClass(score: number): string {
  return score >= 70 ? "bg-emerald-600" : score >= 40 ? "bg-amber-600" : "bg-red-600";
}

export function MasteryBars({
  rows,
  flashConcept,
}: {
  rows: MasteryRow[];
  flashConcept?: string | null;
}) {
  const zh = new Map(CONCEPTS.map((c) => [c.en, c.zh]));
  return (
    <div>
      {rows.map((row) => {
        const delta = row.before === undefined ? 0 : row.score - row.before;
        return (
          <div key={row.concept} className="mb-3">
            <div className="flex items-baseline justify-between text-sm">
              <span className={flashConcept === row.concept ? "font-bold text-indigo-700" : ""}>
                {row.concept}{" "}
                <span className="font-normal text-slate-400">({zh.get(row.concept) ?? ""})</span>
                {row.note ? <span className="ml-2 text-xs text-slate-500">{row.note}</span> : null}
              </span>
              <span className="tabular-nums">
                {Math.round(row.score)}
                {delta !== 0 && (
                  <span className={delta > 0 ? "text-emerald-600" : "text-red-600"}>
                    {" "}
                    ({delta > 0 ? "+" : ""}
                    {delta})
                  </span>
                )}
              </span>
            </div>
            <div className="mt-1 h-2 overflow-hidden rounded-full bg-slate-200">
              <div
                className={`h-full rounded-full transition-all duration-500 ${barClass(row.score)}`}
                style={{ width: `${Math.max(0, Math.min(100, row.score))}%` }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}

export function MasteryPanel({
  mastery,
  startMastery,
  flashConcept,
}: {
  mastery: Record<string, number>;
  startMastery: Record<string, number>;
  flashConcept?: string | null;
}) {
  return (
    <section className="rounded-xl border border-slate-200 bg-white p-5">
      <h3 className="text-base font-semibold">Mastery memory</h3>
      <p className="mb-3 mt-1 text-[13px] text-slate-500">
        Per-concept scores, updated after every answer. Correct +15, wrong −15. You can see
        exactly why a bar moved.
      </p>
      <MasteryBars
        flashConcept={flashConcept}
        rows={CONCEPTS.map((c) => ({
          concept: c.en,
          score: mastery[c.en] ?? 50,
          before: startMastery[c.en] ?? 50,
        }))}
      />
    </section>
  );
}
