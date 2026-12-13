import { NextResponse } from "next/server";
import { z } from "zod";
import { gnaniConfigured, gnaniEvonJSON } from "@/lib/gnani";
import {
  CLAIM_FIELD_QUESTIONS,
  EMPTY_CLAIM,
  confirmationText,
  hasInjury,
  mergeFields,
  missingFields,
  ruleExtract,
  type ClaimFields,
} from "@/lib/claim";

export const maxDuration = 60;

const FieldsSchema = z.object({
  policyNumber: z.string().nullable().optional(),
  vehiclePlate: z.string().nullable().optional(),
  incidentTime: z.string().nullable().optional(),
  location: z.string().nullable().optional(),
  damage: z.string().nullable().optional(),
  thirdParty: z.string().nullable().optional(),
  injuries: z.string().nullable().optional(),
});

const BodySchema = z.object({
  transcript: z.string().min(1).max(4000),
  current: FieldsSchema.optional(),
});

const SYSTEM = `You extract motor insurance claim intake fields from a caller's spoken account of a road accident (synthetic demo data).
Return ONLY a JSON object with exactly these keys: policyNumber, vehiclePlate, incidentTime, location, damage, thirdParty, injuries.
Rules:
- Use only facts stated in the account or the already-recorded fields. Never invent a policy number, plate, time or place.
- The new account may CORRECT an already-recorded field; the corrected value wins.
- thirdParty: "None" if explicitly no other vehicle/person; otherwise a short description.
- injuries: "None" if explicitly nobody was hurt; otherwise a short description of who was hurt and how.
- Use null for anything not stated.
- Keep values short, in English, digits for numbers.`;

export async function POST(request: Request) {
  let body: z.infer<typeof BodySchema>;
  try {
    body = BodySchema.parse(await request.json());
  } catch {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }
  const current: ClaimFields = { ...EMPTY_CLAIM, ...(body.current ?? {}) } as ClaimFields;

  let fields: ClaimFields;
  let engine: string;
  let note: string | null = null;

  if (gnaniConfigured()) {
    try {
      const extracted = await gnaniEvonJSON<Partial<ClaimFields>>({
        system: SYSTEM,
        user: `Already recorded: ${JSON.stringify(current)}\n\nCaller just said: ${body.transcript}`,
      });
      fields = mergeFields(current, extracted);
      engine = "Gnani Evon evon-v3.5";
    } catch (err) {
      fields = mergeFields(current, ruleExtract(body.transcript));
      engine = "Rule-based fallback (Evon unavailable)";
      note = err instanceof Error ? err.message : "Evon call failed";
    }
  } else {
    fields = mergeFields(current, ruleExtract(body.transcript));
    engine = "Rule-based fallback (no Gnani API key on server)";
    note = "Set GNANI_API_KEY to use Gnani Evon evon-v3.5 extraction.";
  }

  const missing = missingFields(fields);
  const emergency = hasInjury(fields);
  return NextResponse.json({
    fields,
    missing,
    emergency,
    engine,
    note,
    nextQuestion: emergency
      ? "Someone may be injured. Please call 112 now and get medical help first. Claim intake is paused — we will continue once everyone is safe."
      : missing.length
        ? CLAIM_FIELD_QUESTIONS[missing[0]]
        : confirmationText(fields),
    complete: missing.length === 0 && !emergency,
  });
}
