// Shared diagnosis shape + the rule-based fallback (built during HackOdisha).
// The rule diagnosis is the prototype's closed-taxonomy lookup: a wrong answer
// maps to its question's one documented misconception. It is shown, clearly
// labelled, whenever the LLM diagnosis is unavailable for any reason.
import type { Question } from "./questions";

export interface DiagnosisPayload {
  diagnosisTitle: string;
  whyThisAnswer: string;
  misconception: string;
  nextStep: string;
  matchedKnownMisconception: boolean;
  source: "llm" | "rule";
  /** Visible label rendered above the diagnosis. */
  label: string;
  modelUsed?: string;
}

export const RULE_LABEL = "Rule-based diagnosis (LLM unavailable)";

export function ruleDiagnosis(
  question: Question,
  choiceIdx: number,
  correct: boolean
): DiagnosisPayload {
  if (correct) {
    return {
      diagnosisTitle: "Correct — that idea is solid",
      whyThisAnswer: `You chose “${question.options[choiceIdx]}”, which matches the Chapter 1 notes.`,
      misconception: `The trap on this question was: ${question.misconception}`,
      nextStep: question.explain,
      matchedKnownMisconception: false,
      source: "rule",
      label: RULE_LABEL,
    };
  }
  return {
    diagnosisTitle: question.misconceptionTitle,
    whyThisAnswer: `You chose “${question.options[choiceIdx]}”. The documented misconception behind this question's distractors is the likely reason.`,
    misconception: question.misconception,
    nextStep: `From your Chapter 1 notes: ${question.explain} The agent will ask about ${question.concept} again next.`,
    matchedKnownMisconception: true,
    source: "rule",
    label: RULE_LABEL,
  };
}
