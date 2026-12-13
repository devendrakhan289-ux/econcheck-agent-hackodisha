// Adaptive question generation (built during HackOdisha).
// The LLM writes a new MCQ for the student's weakest concept, grounded in
// the same Chapter 1 notes. Output is validated server-side (exactly 4
// distinct options, answer index 0-3, non-empty explain/misconception,
// question text not a duplicate of anything already seen). Validation
// failure retries once with the errors fed back; after that — or on any
// provider failure — we fall back to a remaining bank question for the
// concept (or the next-weakest concept that still has one), returned with
// source: "bank-fallback" so the UI can label it honestly.
import { NextResponse } from "next/server";
import { z } from "zod";
import { generateJSON } from "@/lib/ai";
import { CONCEPTS, QUESTIONS } from "@/lib/questions";
import { validateGeneratedQuestion } from "@/lib/validate-question";

export const maxDuration = 60;

const BodySchema = z.object({
  concept: z.string().min(1),
  seenIds: z.array(z.number().int()).default([]),
  seenQuestionTexts: z.array(z.string()).default([]),
  mastery: z.record(z.string(), z.number()).optional(),
  geminiApiKey: z.string().optional(),
  deepseekApiKey: z.string().optional(),
});

// Loose schema on purpose: strict checks live in validateGeneratedQuestion so
// failures produce specific errors we can feed back on the retry.
const RawSchema = z.object({
  question: z.string().optional(),
  options: z.array(z.string()).optional(),
  answer: z.number().optional(),
  explain: z.string().optional(),
  misconception: z.string().optional(),
  misconceptionTitle: z.string().optional(),
});

const SYSTEM = `You write ONE multiple-choice question for an Econometrics Chapter 1 tutor.
HARD RULES:
1. Ground the question ONLY in the Chapter 1 notes provided. Do not introduce concepts outside those notes.
2. The question must test the requested concept and target a misconception documented in the notes.
3. Exactly 4 options, all distinct, exactly one correct. "answer" is the 0-based index of the correct option.
4. Do not repeat or lightly reword any already-seen question listed in the prompt.
5. Output ONLY JSON: {"question": string, "options": [string, string, string, string], "answer": number, "explain": string, "misconception": string, "misconceptionTitle": string}.`;

function bankFallback(
  concept: string,
  seenIds: number[],
  mastery: Record<string, number> | undefined
) {
  const remaining = QUESTIONS.filter((q) => !seenIds.includes(q.id));
  const order = new Map(CONCEPTS.map((c, i) => [c.en, i]));
  const conceptsByWeakness = [...new Set(remaining.map((q) => q.concept))].sort(
    (a, b) =>
      (mastery?.[a] ?? 50) - (mastery?.[b] ?? 50) ||
      (order.get(a) ?? 0) - (order.get(b) ?? 0)
  );
  // Requested concept first, then next-weakest concepts with fresh questions.
  const tryOrder = [concept, ...conceptsByWeakness.filter((c) => c !== concept)];
  for (const c of tryOrder) {
    const q = remaining
      .filter((x) => x.concept === c)
      .sort((a, b) => a.id - b.id)[0];
    if (q) return q;
  }
  return null;
}

export async function POST(request: Request) {
  let body: z.infer<typeof BodySchema>;
  try {
    body = BodySchema.parse(await request.json());
  } catch {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }

  const concept = CONCEPTS.some((c) => c.en === body.concept)
    ? body.concept
    : "Traps";
  const seenTexts = [
    ...body.seenQuestionTexts,
    ...QUESTIONS.filter((q) => body.seenIds.includes(q.id)).map((q) => q.question),
  ];

  const fallbackResponse = (reason: string) => {
    const q = bankFallback(concept, body.seenIds, body.mastery);
    if (!q) {
      return NextResponse.json(
        {
          error:
            "No generated question available and no fresh bank questions remain. " +
            reason,
        },
        { status: 503 }
      );
    }
    return NextResponse.json({
      source: "bank-fallback",
      label: "Bank question (LLM generation unavailable)",
      reason,
      question: q,
    });
  };

  const notes = QUESTIONS.filter((q) => q.concept === concept)
    .map(
      (q) =>
        `- Note: ${q.explain} Annotated misconception "${q.misconceptionTitle}": ${q.misconception}`
    )
    .join("\n");

  let lastErrors: string[] = [];
  for (let attempt = 0; attempt < 2; attempt++) {
    const prompt = `CHAPTER 1 NOTES for concept "${concept}" (the only allowed grounding):
${notes}

Already-seen questions (do NOT repeat or lightly reword these):
${seenTexts.map((t) => `- ${t}`).join("\n") || "- none"}
${attempt > 0 ? `\nYour previous attempt failed validation: ${lastErrors.join("; ")}. Fix every problem.` : ""}

Write one new question testing "${concept}" that targets a documented misconception above.`;

    let result;
    try {
      result = await generateJSON({
        tier: "fast",
        systemInstruction: SYSTEM,
        prompt,
        zodSchema: RawSchema,
        maxOutputTokens: 8192,
        timeoutMs: 25_000,
        bodyKeys: {
          geminiApiKey: body.geminiApiKey,
          deepseekApiKey: body.deepseekApiKey,
        },
      });
    } catch {
      return fallbackResponse("AI provider error.");
    }
    if (!result.ok) return fallbackResponse(result.error);

    const validated = validateGeneratedQuestion(result.data, concept, seenTexts);
    if (validated.ok) {
      return NextResponse.json({
        source: "llm",
        label: `LLM-generated question · ${result.modelUsed}`,
        modelUsed: result.modelUsed,
        question: {
          ...validated.question,
          // Placeholder id; the client reassigns a session-unique id.
          id: 0,
        },
      });
    }
    lastErrors = validated.errors;
  }

  return fallbackResponse(
    `Generated question failed validation twice (${lastErrors.join("; ")}).`
  );
}
