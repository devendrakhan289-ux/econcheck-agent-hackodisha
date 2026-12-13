// LLM diagnosis backend (built during HackOdisha).
// Grounding is hard-coded here, never supplied by the client: the model may
// only use the Chapter 1 notes content embedded below (the question bank's
// explain/misconception fields) and the annotated misconceptions. If the
// student's wrong answer matches no annotated misconception, the model must
// say so explicitly — inventing a misconception is forbidden in the prompt
// and checked again server-side. Any failure (no key, provider error,
// timeout, unparseable JSON) returns the rule-based diagnosis, clearly
// labelled, with HTTP 200 — the student never sees a blank or an error.
import { NextResponse } from "next/server";
import { z } from "zod";
import { generateJSON } from "@/lib/ai";
import { QUESTIONS, type Question } from "@/lib/questions";
import { ruleDiagnosis, type DiagnosisPayload } from "@/lib/diagnosis";

export const maxDuration = 60;

const BodySchema = z.object({
  questionId: z.number().int(),
  // Full question is accepted for LLM-generated questions (not in the bank);
  // for bank questions the server copy wins so grounding can't be spoofed.
  question: z
    .object({
      id: z.number().int(),
      concept: z.string().min(1),
      conceptZh: z.string().default(""),
      question: z.string().min(1),
      options: z.array(z.string().min(1)).length(4),
      answer: z.number().int().min(0).max(3),
      explain: z.string().min(1),
      misconception: z.string().min(1),
      misconceptionTitle: z.string().min(1),
    })
    .optional(),
  choiceIdx: z.number().int().min(0).max(3),
  conceptMastery: z.number().optional(),
  wrongConcepts: z.array(z.string()).optional(),
  geminiApiKey: z.string().optional(),
  deepseekApiKey: z.string().optional(),
});

const DiagnosisSchema = z.object({
  diagnosisTitle: z.string().min(1),
  whyThisAnswer: z.string().min(1),
  misconception: z.string().min(1),
  nextStep: z.string().min(1),
  matchedKnownMisconception: z.boolean(),
});

// Chapter 1 notes, embedded from the bank's explain/misconception fields.
const CHAPTER_NOTES = QUESTIONS.map(
  (q) =>
    `- [${q.concept}] Q${q.id}: ${q.explain} Annotated misconception "${q.misconceptionTitle}": ${q.misconception}`
).join("\n");

const SYSTEM = `You are EconCheck Agent, a tutor diagnosing ONE student's answer to an Econometrics Chapter 1 question.

HARD RULES — never break these:
1. Ground your diagnosis ONLY in the Chapter 1 notes and annotated misconceptions provided in the user message. Do not use outside knowledge, do not introduce concepts that are not in those notes.
2. If the student's wrong answer does NOT match any annotated misconception in the notes, you MUST say so explicitly (e.g. "This answer does not match any known misconception in the Chapter 1 notes") and set matchedKnownMisconception to false. NEVER invent a new misconception to fill the gap.
3. If it does match an annotated misconception, name that misconception and set matchedKnownMisconception to true.
4. For a correct answer, give brief confirming feedback grounded in the notes and set matchedKnownMisconception to false.
5. Output ONLY the structured JSON object requested. Keep each field to 1-3 short sentences, addressed to the student.`;

export async function POST(request: Request) {
  let body: z.infer<typeof BodySchema>;
  try {
    body = BodySchema.parse(await request.json());
  } catch {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }

  const bankQuestion = QUESTIONS.find((q) => q.id === body.questionId);
  const question: Question | undefined =
    bankQuestion ?? (body.question as Question | undefined);
  if (!question) {
    return NextResponse.json({ error: "Unknown question." }, { status: 400 });
  }

  const correct = body.choiceIdx === question.answer;
  const fallback = () => NextResponse.json(ruleDiagnosis(question, body.choiceIdx, correct));

  const prompt = `CHAPTER 1 NOTES (the only allowed grounding):
${CHAPTER_NOTES}

THIS QUESTION [concept: ${question.concept}]:
${question.question}
Options:
${question.options.map((o, i) => `${String.fromCharCode(65 + i)}. ${o}`).join("\n")}
Correct answer: ${String.fromCharCode(65 + question.answer)}. ${question.options[question.answer]}
Student chose: ${String.fromCharCode(65 + body.choiceIdx)}. ${question.options[body.choiceIdx]} (${correct ? "CORRECT" : "WRONG"})
This question's annotated misconception: "${question.misconceptionTitle}" — ${question.misconception}
This question's note: ${question.explain}
Student's current ${question.concept} mastery: ${body.conceptMastery ?? "unknown"} / 100
Concepts the student has got wrong before: ${(body.wrongConcepts ?? []).join(", ") || "none yet"}

Respond with JSON: {"diagnosisTitle": string, "whyThisAnswer": string, "misconception": string, "nextStep": string, "matchedKnownMisconception": boolean}
- diagnosisTitle: short name for the diagnosis (for a correct answer, a short confirmation).
- whyThisAnswer: why the student likely picked that option, grounded only in the notes above.
- misconception: the matched annotated misconception, or an explicit statement that the answer matches no known misconception in the notes.
- nextStep: what to review / what the agent will do next.`;

  try {
    const result = await generateJSON({
      tier: "fast",
      systemInstruction: SYSTEM,
      prompt,
      zodSchema: DiagnosisSchema,
      maxOutputTokens: 8192,
      timeoutMs: 25_000,
      bodyKeys: {
        geminiApiKey: body.geminiApiKey,
        deepseekApiKey: body.deepseekApiKey,
      },
    });
    if (!result.ok) return fallback();

    const data = { ...result.data };
    // Server-side guard: an unmatched wrong answer must say so in words,
    // even if the model only flipped the boolean.
    if (
      !correct &&
      !data.matchedKnownMisconception &&
      !/does not match|no known misconception|not in the (known|annotated)|matches no/i.test(
        data.misconception
      )
    ) {
      data.misconception =
        "This answer does not match any known misconception in the Chapter 1 notes, so no misconception is claimed for it. " +
        data.misconception;
    }

    const payload: DiagnosisPayload = {
      ...data,
      source: "llm",
      label: `LLM diagnosis · ${result.modelUsed}`,
      modelUsed: result.modelUsed,
    };
    return NextResponse.json(payload);
  } catch {
    return fallback();
  }
}
