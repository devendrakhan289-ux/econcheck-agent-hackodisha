// The agent loop strip, always visible (mirrors the prototype).
const STAGES = ["Understand", "Plan", "Act", "Adapt"] as const;
export type Stage = (typeof STAGES)[number];

export function LoopStrip({ stage }: { stage: Stage }) {
  return (
    <nav
      aria-label="Agent loop"
      className="mb-4 flex flex-wrap items-center gap-2 rounded-[10px] border border-slate-200 bg-white px-3.5 py-2.5"
    >
      {STAGES.map((s, i) => (
        <span key={s} className="flex items-center gap-2">
          {i > 0 && <span className="text-slate-400">→</span>}
          <span
            className={
              stage === s
                ? "rounded-full bg-indigo-600 px-3 py-1 text-sm font-semibold text-white"
                : "rounded-full px-3 py-1 text-sm text-slate-500"
            }
          >
            {i + 1} · {s}
          </span>
        </span>
      ))}
    </nav>
  );
}
