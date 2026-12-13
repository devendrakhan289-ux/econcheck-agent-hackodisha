// Server-side validation for LLM-generated questions (built during
// HackOdisha). The model's output is never trusted: a generated question must
// pass every check below before it can reach a student.
import { CONCEPTS, type Question } from "./questions";

export interface RawGeneratedQuestion {
  question?: unknown;
  options?: unknown;
  answer?: unknown;
  explain?: unknown;
  misconception?: unknown;
  misconceptionTitle?: unknown;
}

function normalize(text: string): string {
  return text.toLowerCase().replace(/\s+/g, " ").replace(/[?.!]+$/g, "").trim();
}

/**
 * Validate a raw LLM question for `concept`. Returns the cleaned question
 * (without id — the caller assigns one) or a list of validation errors.
 */
export function validateGeneratedQuestion(
  raw: RawGeneratedQuestion,
  concept: string,
  seenQuestionTexts: string[]
): { ok: true; question: Omit<Question, "id"> } | { ok: false; errors: string[] } {
  const errors: string[] = [];

  const question = typeof raw.question === "string" ? raw.question.trim() : "";
  if (!question) errors.push("question text is empty");

  const options = Array.isArray(raw.options)
    ? raw.options.map((o) => (typeof o === "string" ? o.trim() : ""))
    : [];
  if (options.length !== 4) errors.push(`expected exactly 4 options, got ${options.length}`);
  if (options.some((o) => !o)) errors.push("an option is empty");
  const distinct = new Set(options.map(normalize));
  if (options.length === 4 && distinct.size !== 4)
    errors.push("options are not all distinct");

  const answer = raw.answer;
  if (typeof answer !== "number" || !Number.isInteger(answer) || answer < 0 || answer > 3)
    errors.push("answer index must be an integer 0-3");

  const explain = typeof raw.explain === "string" ? raw.explain.trim() : "";
  if (!explain) errors.push("explain is empty");

  const misconception =
    typeof raw.misconception === "string" ? raw.misconception.trim() : "";
  if (!misconception) errors.push("misconception is empty");

  const misconceptionTitle =
    typeof raw.misconceptionTitle === "string" && raw.misconceptionTitle.trim()
      ? raw.misconceptionTitle.trim()
      : "Generated-question misconception";

  if (question) {
    const seen = new Set(seenQuestionTexts.map(normalize));
    if (seen.has(normalize(question)))
      errors.push("question text duplicates an already-seen question");
  }

  if (errors.length > 0) return { ok: false, errors };

  const conceptZh = CONCEPTS.find((c) => c.en === concept)?.zh ?? "";
  return {
    ok: true,
    question: {
      concept,
      conceptZh,
      question,
      options,
      answer: answer as number,
      explain,
      misconception,
      misconceptionTitle,
      variant: true,
      variantSource:
        "LLM-generated adaptive variant, validated server-side during HackOdisha. Not one of the original 10 questions.",
      generated: true,
    },
  };
}
