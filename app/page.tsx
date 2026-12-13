"use client";

// Student practice screen (built during HackOdisha): start / practice /
// summary mirroring the Dubai prototype, plus LLM diagnosis with a visible
// rule-based fallback, adaptive LLM-generated questions after Q11, and
// session JSON export for the teacher page.
import { useRef, useState } from "react";
import { QUESTIONS, CONCEPTS, type Question } from "@/lib/questions";
import {
  createState,
  selectNext,
  applyAnswer,
  challengeLast,
  summary,
  logEvent,
  type AgentState,
} from "@/lib/agent";
import { ruleDiagnosis, type DiagnosisPayload } from "@/lib/diagnosis";
import {
  byokPayload,
  recordBestScore,
  downloadSession,
  type AnswerRecord,
  type SessionExport,
} from "@/lib/store";
import { LoopStrip, type Stage } from "@/components/LoopStrip";
import { MasteryPanel } from "@/components/MasteryPanel";
import { VoiceAnswerButton, ListenButton } from "@/components/VoiceControls";

type Screen = "start" | "practice" | "summary";
interface Bubble {
  who: "agent" | "student";
  text: string;
}

const MAX_GENERATED = 5;

export default function HomePage() {
  const [screen, setScreen] = useState<Screen>("start");
  const [goal, setGoal] = useState("Prepare for the Chapter 1 quiz");
  const [stage, setStage] = useState<Stage>("Understand");
  const [bubbles, setBubbles] = useState<Bubble[]>([]);
  const [whyLine, setWhyLine] = useState("");
  const [choice, setChoice] = useState<number | null>(null);
  const [diagnosis, setDiagnosis] = useState<DiagnosisPayload | null>(null);
  const [diagnosing, setDiagnosing] = useState(false);
  const [challengeNote, setChallengeNote] = useState<string | null>(null);
  const [flash, setFlash] = useState<string | null>(null);
  const [best, setBest] = useState(0);
  const [generating, setGenerating] = useState(false);
  const [genError, setGenError] = useState<string | null>(null);
  const [questionSource, setQuestionSource] = useState<string | null>(null);
  const [, setVersion] = useState(0);
  const bump = () => setVersion((v) => v + 1);

  const [state, setState] = useState<AgentState | null>(null);
  const [generatedCount, setGeneratedCount] = useState(0);
  const recordsRef = useRef<AnswerRecord[]>([]);
  const diagnosisToken = useRef(0);

  function addBubble(who: Bubble["who"], text: string) {
    setBubbles((b) => [...b, { who, text }]);
  }

  function weakestConcept(s: AgentState): string {
    const order = new Map(CONCEPTS.map((c, i) => [c.en, i]));
    return Object.keys(s.mastery).sort(
      (a, b) => s.mastery[a] - s.mastery[b] || (order.get(a) ?? 0) - (order.get(b) ?? 0)
    )[0];
  }

  function presentQuestion(s: AgentState, q: Question, reason: string, source: string | null) {
    s.current = q;
    setStage("Plan");
    logEvent(s, "Plan", reason);
    setWhyLine("Why this question? " + reason);
    setChoice(null);
    setDiagnosis(null);
    setDiagnosing(false);
    setChallengeNote(null);
    setGenError(null);
    setQuestionSource(source);
    setStage("Act");
    addBubble(
      "agent",
      `Next question — ${q.concept}. Take your time; a wrong answer is useful data, not a failure.`
    );
    bump();
  }

  function askNext() {
    const s = state;
    if (!s) return;
    const next = selectNext(s);
    if (!next) {
      finish();
      return;
    }
    presentQuestion(s, next.question, next.reason, null);
  }

  function start(demo: boolean) {
    const g = goal.trim() || "Prepare for the Chapter 1 quiz";
    const s = createState([...QUESTIONS], { demo, goal: g });
    setState(s);
    recordsRef.current = [];
    setGeneratedCount(0);
    setBubbles([]);
    setScreen("practice");
    setStage("Understand");
    logEvent(
      s,
      "Understand",
      `Goal: “${g}”. Mastery memory starts at 50 for all 7 concepts — nothing assumed.`
    );
    addBubble(
      "agent",
      "Hi, I’m EconCheck Agent. I don’t just mark answers right or wrong — I diagnose which idea you got wrong, remember it, and teach that idea next. " +
        (demo
          ? "Demo script: we start with the classic trap — correlation vs causation."
          : "Let’s find your weak spots, one question at a time.")
    );
    const next = selectNext(s);
    if (next) presentQuestion(s, next.question, next.reason, null);
  }

  async function fetchDiagnosis(
    s: AgentState,
    q: Question,
    choiceIdx: number,
    correct: boolean,
    recordIdx: number,
    token: number
  ) {
    setDiagnosing(true);
    let payload: DiagnosisPayload;
    try {
      const res = await fetch("/api/diagnose", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          questionId: q.id,
          question: q.generated ? q : undefined,
          choiceIdx,
          conceptMastery: s.mastery[q.concept],
          wrongConcepts: Object.keys(s.wrongByConcept),
          ...byokPayload(),
        }),
      });
      if (!res.ok) throw new Error(`diagnose ${res.status}`);
      payload = (await res.json()) as DiagnosisPayload;
      if (!payload.diagnosisTitle || !payload.label) throw new Error("bad payload");
    } catch {
      // Network-level failure: same visible rule-based fallback, client-side.
      payload = ruleDiagnosis(q, choiceIdx, correct);
    }
    const record = recordsRef.current[recordIdx];
    if (record) {
      record.diagnosisTitle = payload.diagnosisTitle;
      record.diagnosisSource = payload.source;
    }
    if (diagnosisToken.current === token) {
      setDiagnosis(payload);
      setDiagnosing(false);
      bump();
    }
  }

  function onAnswer(choiceIdx: number) {
    const s = state;
    if (!s || !s.current || choice !== null) return;
    const q = s.current;
    setChoice(choiceIdx);
    addBubble("student", "I chose: " + q.options[choiceIdx]);
    const res = applyAnswer(s, choiceIdx);
    if (!res) return;
    setFlash(res.concept);
    setStage("Adapt");
    addBubble(
      "agent",
      res.correct
        ? "Correct. " + q.explain
        : "Not quite — but this is exactly what I am here for. Let me name the idea behind it."
    );
    const record: AnswerRecord = {
      questionId: q.id,
      concept: q.concept,
      question: q.question,
      choiceIdx,
      correct: res.correct,
      misconceptionTitle: q.misconceptionTitle,
      diagnosisTitle: null,
      diagnosisSource: null,
      challenged: false,
      masteryBefore: res.before,
      masteryAfter: res.after,
      generated: !!q.generated,
    };
    recordsRef.current.push(record);
    const token = ++diagnosisToken.current;
    void fetchDiagnosis(s, q, choiceIdx, res.correct, recordsRef.current.length - 1, token);
    bump();
  }

  function onChallenge() {
    const s = state;
    if (!s) return;
    const out = challengeLast(s);
    if (out.undone) {
      const record = recordsRef.current[recordsRef.current.length - 1];
      if (record) record.challenged = true;
      setChallengeNote(
        `Noted. ${out.concept} mastery restored to ${out.after}. I’ll remember this diagnosis was wrong.`
      );
      setFlash(out.concept ?? null);
      bump();
    }
  }

  async function generateAdaptive() {
    const s = state;
    if (!s || generating) return;
    setGenerating(true);
    setGenError(null);
    const concept = weakestConcept(s);
    try {
      const res = await fetch("/api/generate-question", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          concept,
          seenIds: s.answeredIds,
          seenQuestionTexts: s.questions
            .filter((q) => s.answeredIds.includes(q.id))
            .map((q) => q.question),
          mastery: s.mastery,
          ...byokPayload(),
        }),
      });
      const data = (await res.json()) as {
        source?: string;
        label?: string;
        reason?: string;
        question?: Question;
        error?: string;
      };
      if (!res.ok || !data.question) {
        throw new Error(data.error || `generate-question ${res.status}`);
      }
      let q = data.question;
      let active = s;
      if (data.source === "llm") {
        const n = generatedCount + 1;
        setGeneratedCount(n);
        q = { ...q, id: 1000 + n };
        active = { ...s, questions: [...s.questions, q] };
        setState(active);
      }
      setScreen("practice");
      presentQuestion(
        active,
        q,
        `Adaptive question for your weakest concept, ${concept} (${active.mastery[concept]}).` +
          (data.reason ? ` ${data.reason}` : ""),
        data.label ?? null
      );
    } catch (err) {
      setGenError(
        err instanceof Error
          ? err.message
          : "Could not generate a question. Your session is unchanged."
      );
    } finally {
      setGenerating(false);
    }
  }

  function buildSession(s: AgentState): SessionExport {
    const sum = summary(s);
    return {
      app: "econcheck-agent-llm",
      version: 1,
      exportedAt: new Date().toISOString(),
      goal: s.goal,
      correct: sum.correct,
      total: sum.total,
      perConcept: sum.perConcept,
      mastery: { ...s.mastery },
      records: recordsRef.current,
      challenges: s.challenges.map((c) => ({
        ...c,
        diagnosisTitle:
          recordsRef.current.find((r) => r.questionId === c.questionId && r.challenged)
            ?.diagnosisTitle ?? null,
      })),
    };
  }

  function finish() {
    const s = state;
    if (!s) return;
    setState({ ...s, finished: true });
    setStage("Adapt");
    setScreen("summary");
    const sum = summary(s);
    setBest(recordBestScore(sum.correct));
    addBubble(
      "agent",
      `Session complete. ${sum.correct} of ${sum.total} correct. ` +
        (sum.weakest.length
          ? "Still shaky: " + sum.weakest.map((w) => w.concept).join(", ") + "."
          : "No concept below 50 — solid.")
    );
    bump();
  }

  const current = state?.current ?? null;
  const answeredCurrent = choice !== null;
  const q11Done = !!state && state.answeredIds.includes(11);
  const canGenerate =
    q11Done && generatedCount < MAX_GENERATED && !generating;
  const sum = state && screen === "summary" ? summary(state) : null;

  return (
    <>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <LoopStrip stage={stage} />
        <span className="rounded-full border border-indigo-200 bg-indigo-50 px-3.5 py-1.5 text-sm text-indigo-800">
          Goal: {state?.goal ?? goal}
        </span>
      </div>

      {screen === "start" && (
        <section className="mb-4 rounded-xl border border-slate-200 bg-white p-6">
          <h2 className="mb-2.5 text-[21px] font-semibold">Practice with an agent, not a quiz</h2>
          <p className="text-[15px] text-slate-700">
            You practise Econometrics Chapter 1 by conversation. A wrong answer is not a
            failure — the agent names the exact misconception behind it (diagnosed by an
            LLM grounded only in your Chapter 1 notes, with a clearly labelled rule-based
            fallback), updates your per-concept mastery memory, asks the next question
            about your weakest concept, and after the bank it can generate adaptive
            questions on the spot.
          </p>
          <label htmlFor="goalInput" className="mb-1.5 mt-4 block text-sm font-semibold">
            Your goal for this session
          </label>
          <input
            id="goalInput"
            type="text"
            value={goal}
            maxLength={120}
            onChange={(e) => setGoal(e.target.value)}
            className="w-full max-w-[520px] rounded-lg border border-slate-300 px-3 py-2.5 text-[15px]"
          />
          <div className="mt-4 flex flex-wrap gap-2.5">
            <button
              type="button"
              onClick={() => start(false)}
              className="rounded-lg bg-indigo-600 px-5 py-2.5 text-[15px] font-semibold text-white hover:bg-indigo-700"
            >
              Start practice
            </button>
            <button
              type="button"
              onClick={() => start(true)}
              className="rounded-lg border border-indigo-200 bg-indigo-50 px-5 py-2.5 text-[15px] font-semibold text-indigo-800 hover:bg-indigo-100"
            >
              ▶ Demo script: start with the correlation question
            </button>
          </div>
          <p className="mt-3 text-[13px] text-slate-500">
            Chapter 1 only · 11 bank questions (10 verified + 1 labelled template variant) ·
            LLM diagnosis &amp; adaptive questions via the server, or your own key in
            Settings (BYOK). Best score stays in this browser.
          </p>
        </section>
      )}

      {screen === "practice" && state && current && (
        <div className="grid items-start gap-4 lg:grid-cols-[1.55fr_1fr]">
          <div>
            <section className="mb-4 rounded-xl border border-slate-200 bg-white p-5">
              <span className="text-sm text-slate-500">
                Answered {state.totalAnswered} · {current.concept}
                {current.generated ? " · LLM-generated" : ""}
              </span>
              <div className="mt-2.5 max-h-[260px] overflow-y-auto" aria-live="polite">
                {bubbles.map((b, i) => (
                  <div
                    key={i}
                    className={
                      b.who === "agent"
                        ? "my-2 max-w-[92%] rounded-[10px] bg-indigo-50 px-3.5 py-2.5 text-[15px] text-indigo-950"
                        : "my-2 ml-auto max-w-[92%] rounded-[10px] bg-slate-100 px-3.5 py-2.5 text-right text-[15px]"
                    }
                  >
                    {b.text}
                  </div>
                ))}
              </div>
            </section>

            <section className="mb-4 rounded-xl border border-slate-200 bg-white p-5">
              <span className="inline-block rounded-full border border-emerald-200 bg-emerald-50 px-3 py-0.5 text-[13px] font-semibold text-emerald-800">
                {current.concept} ({current.conceptZh})
              </span>
              {questionSource && (
                <span className="ml-2 inline-block rounded-full border border-violet-200 bg-violet-50 px-3 py-0.5 text-[13px] font-semibold text-violet-800">
                  {questionSource}
                </span>
              )}
              <h2 className="mb-3.5 mt-2 text-xl font-semibold">{current.question}</h2>
              <div className="grid gap-2.5">
                {current.options.map((opt, i) => {
                  let cls =
                    "rounded-lg border border-slate-300 bg-white px-3.5 py-3 text-left text-[15px]";
                  if (answeredCurrent && i === current.answer)
                    cls += " border-emerald-600 bg-emerald-50";
                  else if (answeredCurrent && i === choice)
                    cls += " border-red-600 bg-red-50";
                  else if (!answeredCurrent) cls += " cursor-pointer hover:border-indigo-600 hover:bg-indigo-50";
                  return (
                    <button
                      key={i}
                      type="button"
                      disabled={answeredCurrent}
                      onClick={() => onAnswer(i)}
                      className={cls}
                    >
                      {String.fromCharCode(65 + i)}. {opt}
                    </button>
                  );
                })}
              </div>
              {!answeredCurrent && (
                <VoiceAnswerButton options={current.options} onAnswer={onAnswer} />
              )}
              <p className="mt-3.5 text-[13px] text-slate-500">{whyLine}</p>

              {answeredCurrent && (
                <div
                  className={
                    choice === current.answer
                      ? "mt-4 rounded-[10px] border border-emerald-200 bg-emerald-50 px-4 py-3.5 text-[15px]"
                      : "mt-4 rounded-[10px] border border-amber-300 bg-amber-50 px-4 py-3.5 text-[15px]"
                  }
                >
                  {diagnosing && !diagnosis && (
                    <p className="text-slate-600">Diagnosing your answer…</p>
                  )}
                  {diagnosis && (
                    <>
                      <div className="text-xs font-bold uppercase tracking-wide text-amber-800">
                        {choice === current.answer ? "Feedback" : "Diagnosis — the misconception behind your answer"}
                        {" · "}
                        {diagnosis.label}
                      </div>
                      <div className="my-1.5 text-[19px] font-bold">{diagnosis.diagnosisTitle}</div>
                      <p>{diagnosis.whyThisAnswer}</p>
                      <p className="mt-1.5">{diagnosis.misconception}</p>
                      {!diagnosis.matchedKnownMisconception && choice !== current.answer && (
                        <p className="mt-1.5 text-sm font-semibold text-amber-900">
                          No known misconception matched — none is claimed.
                        </p>
                      )}
                      <p className="mt-1.5 text-sm text-stone-600">
                        Next step: {diagnosis.nextStep}
                      </p>
                      <div className="mt-2.5">
                        <ListenButton
                          text={`${diagnosis.diagnosisTitle}. ${diagnosis.whyThisAnswer} ${diagnosis.misconception} Next step: ${diagnosis.nextStep}`}
                        />
                      </div>
                    </>
                  )}
                  {state.lastResult && (
                    <div className="mt-2 text-[13px] text-slate-600">
                      {current.concept} mastery {state.lastResult.before} →{" "}
                      {challengeNote ? state.mastery[current.concept] : state.lastResult.after} (
                      {state.lastResult.delta > 0 ? "+" : ""}
                      {state.lastResult.delta}
                      {challengeNote ? ", restored by challenge" : ""}).
                    </div>
                  )}
                  {choice !== current.answer && !challengeNote && (
                    <button
                      type="button"
                      onClick={onChallenge}
                      className="mt-2.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      That wasn’t my mistake — challenge this diagnosis
                    </button>
                  )}
                  {challengeNote && (
                    <p className="mt-2 text-sm text-emerald-700">{challengeNote}</p>
                  )}
                </div>
              )}

              {answeredCurrent && (
                <div className="mt-4 flex flex-wrap gap-2.5">
                  <button
                    type="button"
                    onClick={askNext}
                    className="rounded-lg bg-indigo-600 px-5 py-2.5 text-[15px] font-semibold text-white hover:bg-indigo-700"
                  >
                    {state.answeredIds.length >= state.questions.length
                      ? "See my mastery summary"
                      : "Next question"}
                  </button>
                  {canGenerate && (
                    <button
                      type="button"
                      onClick={generateAdaptive}
                      className="rounded-lg border border-violet-300 bg-violet-50 px-5 py-2.5 text-[15px] font-semibold text-violet-800 hover:bg-violet-100"
                    >
                      ✦ Generate an adaptive LLM question ({weakestConcept(state)})
                    </button>
                  )}
                  {generating && <span className="self-center text-sm text-slate-500">Generating…</span>}
                </div>
              )}
              {genError && (
                <p className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-800">
                  {genError}
                </p>
              )}
            </section>
          </div>

          <div>
            <MasteryPanel
              mastery={state.mastery}
              startMastery={state.startMastery}
              flashConcept={flash}
            />
            <section className="mt-4 rounded-xl border border-slate-200 bg-white p-5">
              <h3 className="text-base font-semibold">Agent log</h3>
              <p className="mb-3 mt-1 text-[13px] text-slate-500">
                Every step the agent takes, in the open.
              </p>
              <ol className="max-h-[320px] overflow-y-auto text-[13.5px]">
                {state.log.map((entry, i) => (
                  <li key={i} className="border-b border-slate-100 py-1.5 text-slate-700">
                    <span className="inline-block min-w-[74px] text-[11px] font-bold uppercase tracking-wide text-indigo-600">
                      {entry.stage}
                    </span>{" "}
                    {entry.text}
                  </li>
                ))}
              </ol>
            </section>
          </div>
        </div>
      )}

      {screen === "summary" && state && sum && (
        <section className="mb-4 rounded-xl border border-slate-200 bg-white p-6">
          <h2 className="mb-2.5 text-[21px] font-semibold">
            Session complete — here is what changed
          </h2>
          <p className="text-base">
            You answered {sum.correct} of {sum.total} correctly — but the score is not the
            point. Here is what changed in your mastery memory:
          </p>
          <h3 className="mb-2 mt-4 text-base font-semibold">Mastery: before → after</h3>
          <ul className="list-disc pl-5 text-[15px]">
            {sum.perConcept.map((c) => (
              <li key={c.concept} className="my-1.5">
                <strong>{c.concept}:</strong> {c.before} → {c.after} (
                {c.after - c.before >= 0 ? "+" : ""}
                {c.after - c.before}){c.after < 50 ? " — review this one" : ""}
              </li>
            ))}
          </ul>
          <p className="mt-3 text-sm text-emerald-700">
            {[
              sum.challenges > 0
                ? `${sum.challenges} diagnosis challenged and corrected`
                : null,
              sum.repeatedMistakes.length > 0
                ? `repeated the same misconception in: ${sum.repeatedMistakes.join(", ")}`
                : null,
            ]
              .filter(Boolean)
              .join("; ") || "No diagnoses challenged. Every diagnosis stood."}
          </p>
          <p className="mt-2 text-[13px] text-slate-500">
            Best score on this device: {best} correct in a session (stored only in this
            browser, never uploaded).
          </p>
          <div className="mt-4 flex flex-wrap gap-2.5">
            <button
              type="button"
              onClick={() => {
                setScreen("start");
                setStage("Understand");
              }}
              className="rounded-lg bg-indigo-600 px-5 py-2.5 text-[15px] font-semibold text-white hover:bg-indigo-700"
            >
              Practice again
            </button>
            <button
              type="button"
              onClick={() => downloadSession(buildSession(state))}
              className="rounded-lg border border-slate-300 bg-white px-5 py-2.5 text-[15px] font-semibold text-slate-700 hover:bg-slate-50"
            >
              ⬇ Export session JSON (for your teacher)
            </button>
            {canGenerate && (
              <button
                type="button"
                onClick={generateAdaptive}
                className="rounded-lg border border-violet-300 bg-violet-50 px-5 py-2.5 text-[15px] font-semibold text-violet-800 hover:bg-violet-100"
              >
                ✦ One more: adaptive LLM question ({weakestConcept(state)})
              </button>
            )}
            {generating && <span className="self-center text-sm text-slate-500">Generating…</span>}
          </div>
          {genError && (
            <p className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-800">
              {genError}
            </p>
          )}
          <p className="mt-3 text-[13px] text-slate-500">
            Teachers: import exported session JSONs on the{" "}
            <a href="/teacher" className="font-semibold text-indigo-600 hover:underline">
              Teacher page
            </a>{" "}
            to see the class misconception heatmap. No session data is stored on the server.
          </p>
        </section>
      )}
    </>
  );
}
