// Gnani PS2 (HackOdisha Best Use of Gnani.ai): voice-first motor insurance
// claim intake after a road accident. Built during HackOdisha 6.0.
// Stack per problem statement: Gnani Prisma STT -> Gnani Evon LLM
// (evon-v3.5, field extraction) -> Gnani Timbre TTS (spoken confirmation).
// No Agent Builder. Synthetic demo data only; never promises a payout.

export interface ClaimFields {
  policyNumber: string | null;
  vehiclePlate: string | null;
  incidentTime: string | null;
  location: string | null;
  damage: string | null;
  thirdParty: string | null;
  injuries: string | null;
}

export const CLAIM_FIELD_LABELS: Record<keyof ClaimFields, string> = {
  policyNumber: "Policy number",
  vehiclePlate: "Vehicle plate",
  incidentTime: "Incident time",
  location: "Location",
  damage: "Damage",
  thirdParty: "Third party involved",
  injuries: "Injuries",
};

export const CLAIM_FIELD_QUESTIONS: Record<keyof ClaimFields, string> = {
  policyNumber: "What is your policy number?",
  vehiclePlate: "What is your vehicle registration plate number?",
  incidentTime: "When did the accident happen?",
  location: "Where did the accident happen?",
  damage: "What damage did your vehicle take?",
  thirdParty: "Was another vehicle or person involved? If so, who?",
  injuries: "Was anyone injured?",
};

export const EMPTY_CLAIM: ClaimFields = {
  policyNumber: null,
  vehiclePlate: null,
  incidentTime: null,
  location: null,
  damage: null,
  thirdParty: null,
  injuries: null,
};

export function missingFields(fields: ClaimFields): (keyof ClaimFields)[] {
  return (Object.keys(CLAIM_FIELD_LABELS) as (keyof ClaimFields)[]).filter(
    (k) => !fields[k]?.trim()
  );
}

/** Injuries stated as anything other than an explicit "none" pause intake. */
export function hasInjury(fields: ClaimFields): boolean {
  const v = fields.injuries?.trim().toLowerCase();
  if (!v) return false;
  return !/^(none|no|no one|nobody|no injuries|no injury|not injured|uninjured|nil)\b/.test(v);
}

export function mergeFields(
  current: ClaimFields,
  update: Partial<ClaimFields>
): ClaimFields {
  const out = { ...current };
  (Object.keys(CLAIM_FIELD_LABELS) as (keyof ClaimFields)[]).forEach((k) => {
    const v = update[k];
    if (typeof v === "string" && v.trim()) out[k] = v.trim();
  });
  return out;
}

export function confirmationText(fields: ClaimFields): string {
  const parts = (Object.keys(CLAIM_FIELD_LABELS) as (keyof ClaimFields)[])
    .filter((k) => fields[k])
    .map((k) => `${CLAIM_FIELD_LABELS[k]}: ${fields[k]}`);
  return `Here is what I have recorded. ${parts.join(". ")}. Please say "correct" to confirm, or tell me what to change. This is a demo with synthetic data and does not promise any payout.`;
}

/**
 * Rule-based fallback extraction, used ONLY when no Gnani key is configured
 * (or Evon fails) and always labelled as such in the UI. It never pretends
 * to be Evon.
 */
export function ruleExtract(transcript: string): Partial<ClaimFields> {
  const t = transcript;
  const out: Partial<ClaimFields> = {};
  const policy = t.match(/policy(?:\s*(?:number|no\.?))?\s*(?:is|:)?\s*([A-Za-z0-9][A-Za-z0-9\-/]{3,})/i);
  if (policy) out.policyNumber = policy[1].toUpperCase();
  const plate = t.match(/\b([A-Z]{2}\s?\d{1,2}\s?[A-Z]{1,3}\s?\d{3,4})\b/i);
  if (plate) out.vehiclePlate = plate[1].toUpperCase().replace(/\s+/g, " ");
  const time = t.match(
    /\b((?:today|yesterday)\s+at\s+\d{1,2}(?::\d{2})?\s*(?:am|pm)|\d{1,2}(?::\d{2})?\s*(?:am|pm)(?:\s*(?:today|yesterday))?|this morning|this evening|last night|today|yesterday)\b/i
  );
  if (time) out.incidentTime = time[1].trim();
  const loc = t.match(/\b(?:at|near|on)\s+([A-Z][A-Za-z]+(?:\s+[A-Z][A-Za-z]+){0,3}(?:\s+(?:Road|Street|Highway|Cross|Junction|Bridge|Nagar|Chowk))?)/);
  if (loc) out.location = loc[1].trim();
  if (/no one (?:was )?hurt|nobody (?:was )?hurt|no injuries|not injured/i.test(t)) {
    out.injuries = "None";
  } else if (/\b(injur\w*|hurt|bleeding|fracture|hospital|ambulance)\b/i.test(t)) {
    const m = t.match(/[^.]*\b(?:injur\w*|hurt|bleeding|fracture|hospital|ambulance)\b[^.]*/i);
    out.injuries = m ? m[0].trim() : "Injury reported";
  }
  if (/no (?:other|third)|nobody else|single vehicle|hit (?:a|the) (?:wall|tree|pole|divider)/i.test(t)) {
    out.thirdParty = "None";
  } else if (/\b(?:another|other)\s+(?:car|vehicle|bike|truck|auto)\b/i.test(t)) {
    const m = t.match(/[^.]*\b(?:another|other)\s+(?:car|vehicle|bike|truck|auto)\b[^.]*/i);
    out.thirdParty = m ? m[0].trim() : "Another vehicle";
  }
  const dmg = t.match(/[^.]*\b(?:damage\w*|dent\w*|broken|cracked|smashed|bumper|headlight|mirror|bonnet|door)\b[^.]*/i);
  if (dmg) out.damage = dmg[0].trim();
  return out;
}
