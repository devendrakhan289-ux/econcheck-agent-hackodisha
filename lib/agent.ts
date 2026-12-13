// EconCheck Agent — the agent loop. Ported from the pre-existing Dubai
// prototype (prototype/agent.js, built before HackOdisha): the pure logic
// (createState / selectNext / applyAnswer / challengeLast / summary) is
// unchanged; only TypeScript types were added and the browser UI binding
// was replaced by React components during the hackathon.
// Loop: Understand → Plan → Act → Adapt.
// Mastery model (inspectable, shown on screen): every concept starts at 50.
// Correct +15, wrong −15, clamped 0–100. A successful challenge undoes the
// −15 and is logged. No hidden scoring anywhere.
import { CONCEPTS, type Question } from "./questions";

export const MASTERY_START = 50;
export const STEP = 15;

export interface LogEntry {
  stage: string;
  text: string;
}

export interface LastResult {
  question: Question;
  choiceIdx: number;
  correct: boolean;
  delta: number;
  concept: string;
  before: number;
  after: number;
  challenged: boolean;
}

export interface AgentState {
  questions: Question[];
  demo: boolean;
  goal: string;
  mastery: Record<string, number>;
  startMastery: Record<string, number>;
  answeredIds: number[];
  correctCount: number;
  totalAnswered: number;
  wrongByConcept: Record<string, number>;
  challenges: { questionId: number; concept: string }[];
  log: LogEntry[];
  current: Question | null;
  lastResult: LastResult | null;
  finished: boolean;
}

export interface Diagnosis {
  title: string;
  note: string;
  explain: string;
  source: string;
}

export interface AnswerResult {
  correct: boolean;
  delta: number;
  concept: string;
  before: number;
  after: number;
  diagnosis: Diagnosis | null;
}

function clamp(v: number): number {
  return Math.max(0, Math.min(100, v));
}

export function createState(
  questions: Question[],
  opts: { demo?: boolean; goal?: string } = {}
): AgentState {
  const mastery: Record<string, number> = {};
  const startMastery: Record<string, number> = {};
  CONCEPTS.forEach((c) => {
    mastery[c.en] = MASTERY_START;
    startMastery[c.en] = MASTERY_START;
  });
  return {
    questions,
    demo: !!opts.demo,
    goal: opts.goal || "Prepare for the Chapter 1 quiz",
    mastery,
    startMastery,
    answeredIds: [],
    correctCount: 0,
    totalAnswered: 0,
    wrongByConcept: {},
    challenges: [],
    log: [],
    current: null,
    lastResult: null,
    finished: false,
  };
}

export function logEvent(state: AgentState, stage: string, text: string): void {
  state.log.push({ stage, text });
}

// Pick the next question. Returns { question, reason } or null when done.
export function selectNext(
  state: AgentState
): { question: Question; reason: string } | null {
  const remaining = state.questions.filter(
    (q) => state.answeredIds.indexOf(q.id) === -1
  );
  if (remaining.length === 0) return null;

  // Demo script: the first question is always Q10 (correlation vs causation),
  // so the recorded 2-minute demo follows the video outline beat for beat.
  if (state.demo && state.answeredIds.length === 0) {
    let q10: Question | null = null;
    remaining.forEach((q) => {
      if (q.id === 10) q10 = q;
    });
    if (q10) {
      return {
        question: q10,
        reason:
          "Demo script: starting with the correlation question (Traps) — the classic trap, first.",
      };
    }
  }

  // Weakest concept that still has a fresh question wins. Ties break by
  // the chapter's concept order (Definition first), not alphabetically.
  const byConcept: Record<string, Question[]> = {};
  remaining.forEach((q) => {
    (byConcept[q.concept] = byConcept[q.concept] || []).push(q);
  });
  const order: Record<string, number> = {};
  CONCEPTS.forEach((c, i) => {
    order[c.en] = i;
  });
  function byMasteryThenOrder(a: string, b: string): number {
    if (state.mastery[a] !== state.mastery[b])
      return state.mastery[a] - state.mastery[b];
    return (order[a] || 0) - (order[b] || 0);
  }
  const concepts = Object.keys(byConcept).sort(byMasteryThenOrder);
  const weakest = concepts[0];
  const picked = byConcept[weakest]
    .slice()
    .sort((a, b) => a.id - b.id)[0];

  let reason =
    "Weakest concept is " +
    weakest +
    " (" +
    state.mastery[weakest] +
    ") — asking a " +
    weakest +
    " question next.";
  // If some other concept is weaker but has no fresh questions, say so.
  const allConcepts = Object.keys(state.mastery).sort(byMasteryThenOrder);
  const globalWeakest = allConcepts[0];
  if (globalWeakest !== weakest) {
    reason =
      "No fresh questions left on " +
      globalWeakest +
      " (" +
      state.mastery[globalWeakest] +
      ") — moving to the next weakest concept, " +
      weakest +
      " (" +
      state.mastery[weakest] +
      ").";
  }
  return { question: picked, reason };
}

// Answer the current question. Returns the result for the UI to render.
export function applyAnswer(
  state: AgentState,
  choiceIdx: number
): AnswerResult | null {
  const q = state.current;
  if (!q) return null;
  const correct = choiceIdx === q.answer;
  const before = state.mastery[q.concept];
  const delta = correct ? STEP : -STEP;
  state.mastery[q.concept] = clamp(before + delta);
  state.answeredIds.push(q.id);
  state.totalAnswered += 1;
  if (correct) state.correctCount += 1;
  else state.wrongByConcept[q.concept] = (state.wrongByConcept[q.concept] || 0) + 1;

  const pickedText = q.options[choiceIdx];
  logEvent(
    state,
    "Act",
    "You chose “" + pickedText + "” — " + (correct ? "correct." : "not correct.")
  );
  if (!correct) {
    logEvent(state, "Act", "Diagnosed misconception: " + q.misconceptionTitle + ".");
  }
  logEvent(
    state,
    "Adapt",
    q.concept +
      " mastery " +
      before +
      " → " +
      state.mastery[q.concept] +
      " (" +
      (delta > 0 ? "+" : "") +
      delta +
      ")."
  );

  state.lastResult = {
    question: q,
    choiceIdx,
    correct,
    delta,
    concept: q.concept,
    before,
    after: state.mastery[q.concept],
    challenged: false,
  };
  return {
    correct,
    delta,
    concept: q.concept,
    before,
    after: state.mastery[q.concept],
    diagnosis: correct
      ? null
      : {
          title: q.misconceptionTitle,
          note: q.misconception,
          explain: q.explain,
          source: "From your Chapter 1 notes",
        },
  };
}

// "That wasn't my mistake" — undo the penalty, correct the memory, log it.
export function challengeLast(state: AgentState): {
  undone: boolean;
  concept?: string;
  after?: number;
} {
  const r = state.lastResult;
  if (!r || r.correct || r.challenged) return { undone: false };
  state.mastery[r.concept] = clamp(state.mastery[r.concept] - r.delta);
  r.challenged = true;
  state.challenges.push({ questionId: r.question.id, concept: r.concept });
  logEvent(
    state,
    "Adapt",
    "Challenge accepted: that diagnosis was wrong — " +
      r.concept +
      " mastery " +
      r.after +
      " → " +
      state.mastery[r.concept] +
      ". Memory corrected."
  );
  return { undone: true, concept: r.concept, after: state.mastery[r.concept] };
}

export interface Summary {
  correct: number;
  total: number;
  perConcept: { concept: string; before: number; after: number }[];
  weakest: { concept: string; before: number; after: number }[];
  challenges: number;
  repeatedMistakes: string[];
}

export function summary(state: AgentState): Summary {
  const weakest = Object.keys(state.mastery)
    .map((c) => ({
      concept: c,
      before: state.startMastery[c],
      after: state.mastery[c],
    }))
    .sort((a, b) => a.after - b.after);
  const repeated = Object.keys(state.wrongByConcept).filter(
    (c) => state.wrongByConcept[c] > 1
  );
  return {
    correct: state.correctCount,
    total: state.totalAnswered,
    perConcept: weakest,
    weakest: weakest.filter((c) => c.after < 50),
    challenges: state.challenges.length,
    repeatedMistakes: repeated,
  };
}
