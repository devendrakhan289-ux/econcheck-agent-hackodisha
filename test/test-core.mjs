// Node unit test for the EconCheck Agent core (no DOM needed).
// Ported from the Dubai prototype's test/test-core.js (same 10 checks).
// The core now lives in TypeScript (lib/questions.ts + lib/agent.ts), so this
// transpiles those two files with the project's TypeScript compiler into a
// temp dir and imports the result — the logic under test is the real code.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import assert from "node:assert";
import ts from "typescript";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "econcheck-test-"));

function transpile(rel, outName, rewrites = {}) {
  let src = fs.readFileSync(path.join(root, rel), "utf8");
  for (const [from, to] of Object.entries(rewrites)) src = src.replaceAll(from, to);
  const { outputText } = ts.transpileModule(src, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
    fileName: rel,
  });
  fs.writeFileSync(path.join(tmp, outName), outputText);
}

transpile("lib/questions.ts", "questions.mjs");
transpile("lib/agent.ts", "agent.mjs", { '"./questions"': '"./questions.mjs"' });

const { QUESTIONS } = await import(pathToFileURL(path.join(tmp, "questions.mjs")).href);
const Agent = await import(pathToFileURL(path.join(tmp, "agent.mjs")).href);

let pass = 0;
function check(name, fn) {
  fn();
  pass++;
  console.log("ok - " + name);
}

// --- bank integrity ---
check("bank: 11 questions, 4 options each, valid answer index, diagnosis present", () => {
  assert.strictEqual(QUESTIONS.length, 11);
  QUESTIONS.forEach((q) => {
    assert.strictEqual(q.options.length, 4, "Q" + q.id);
    assert.ok(q.answer >= 0 && q.answer < 4, "Q" + q.id);
    assert.ok(q.explain && q.misconception && q.misconceptionTitle, "Q" + q.id);
    assert.ok(q.zh && q.zh.question, "Q" + q.id + " keeps the Chinese original");
  });
  assert.strictEqual(QUESTIONS.filter((q) => q.variant).length, 1);
  assert.strictEqual(QUESTIONS.find((q) => q.variant).id, 11);
});

// --- demo flow: the exact 2-minute demo beats ---
check("demo: first question is Q10 (correlation)", () => {
  const s = Agent.createState(QUESTIONS, { demo: true });
  const next = Agent.selectNext(s);
  assert.strictEqual(next.question.id, 10);
  s.current = next.question;
});
check("demo: wrong answer on Q10 diagnoses the trap and drops Traps 50 -> 35", () => {
  const s = Agent.createState(QUESTIONS, { demo: true });
  s.current = Agent.selectNext(s).question;
  const res = Agent.applyAnswer(s, 1); // "Correlation equals causation"
  assert.strictEqual(res.correct, false);
  assert.strictEqual(res.diagnosis.title, "Treating correlation as causation");
  assert.strictEqual(res.concept, "Traps");
  assert.strictEqual(res.before, 50);
  assert.strictEqual(res.after, 35);
  assert.strictEqual(s.mastery.Traps, 35);
});
check("demo: next question targets the weak concept (Q11 variant on Traps)", () => {
  const s = Agent.createState(QUESTIONS, { demo: true });
  s.current = Agent.selectNext(s).question;
  Agent.applyAnswer(s, 1);
  const next = Agent.selectNext(s);
  assert.strictEqual(next.question.id, 11);
  assert.ok(next.reason.includes("Traps"));
});
check("demo: correct answer on Q11 raises Traps 35 -> 50", () => {
  const s = Agent.createState(QUESTIONS, { demo: true });
  s.current = Agent.selectNext(s).question;
  Agent.applyAnswer(s, 1);
  s.current = Agent.selectNext(s).question;
  const res = Agent.applyAnswer(s, 1); // Q11 answer is 1
  assert.strictEqual(res.correct, true);
  assert.strictEqual(res.after, 50);
});

// --- challenge flow ---
check("challenge: undoes the -15 and is logged", () => {
  const s = Agent.createState(QUESTIONS, { demo: true });
  s.current = Agent.selectNext(s).question;
  Agent.applyAnswer(s, 1);
  assert.strictEqual(s.mastery.Traps, 35);
  const out = Agent.challengeLast(s);
  assert.strictEqual(out.undone, true);
  assert.strictEqual(s.mastery.Traps, 50);
  assert.strictEqual(s.challenges.length, 1);
  assert.strictEqual(Agent.challengeLast(s).undone, false); // can't challenge twice
});
check("challenge: cannot challenge a correct answer", () => {
  const s = Agent.createState(QUESTIONS, {});
  s.current = Agent.selectNext(s).question; // Q1
  Agent.applyAnswer(s, 0); // correct
  assert.strictEqual(Agent.challengeLast(s).undone, false);
});

// --- normal mode + full session ---
check("normal mode: starts at Q1 (lowest id, all concepts tied at 50)", () => {
  const s = Agent.createState(QUESTIONS, {});
  assert.strictEqual(Agent.selectNext(s).question.id, 1);
});
check("selection: after a wrong Model answer, next question is the other Model question", () => {
  const s = Agent.createState(QUESTIONS, {});
  s.current = Agent.selectNext(s).question; // Q1 Definition
  Agent.applyAnswer(s, 0); // correct: Definition 65
  s.current = Agent.selectNext(s).question; // Q2 Purpose
  Agent.applyAnswer(s, 2); // correct: Purpose 65
  s.current = Agent.selectNext(s).question; // Q3 Model (tied 50, lowest id)
  assert.strictEqual(s.current.id, 3);
  const res = Agent.applyAnswer(s, 0); // wrong (Q3 answer is 2)
  assert.strictEqual(res.correct, false);
  assert.strictEqual(s.mastery.Model, 35);
  const next = Agent.selectNext(s);
  assert.strictEqual(next.question.id, 4); // the other Model question
  assert.ok(next.reason.includes("Model"));
});
check("full session: answer everything, selectNext returns null, summary adds up", () => {
  const s = Agent.createState(QUESTIONS, {});
  let answered = 0;
  let guard = 0;
  while (guard++ < 30) {
    const next = Agent.selectNext(s);
    if (!next) break;
    s.current = next.question;
    // answer correctly except Q3 (deliberate miss)
    const choice = next.question.id === 3 ? 0 : next.question.answer;
    Agent.applyAnswer(s, choice);
    answered++;
  }
  assert.strictEqual(answered, 11);
  assert.strictEqual(Agent.selectNext(s), null);
  const sum = Agent.summary(s);
  assert.strictEqual(sum.correct, 10);
  assert.strictEqual(sum.total, 11);
  assert.strictEqual(sum.perConcept.length, 7);
  // Q3 missed (Model 50 -> 35), then Q4 answered right (Model 35 -> 50):
  // the agent re-tested the weak concept and the student fixed it.
  assert.strictEqual(sum.perConcept.find((c) => c.concept === "Model").after, 50);
  assert.strictEqual(sum.weakest.length, 0);
  assert.strictEqual(sum.repeatedMistakes.length, 0);
});

fs.rmSync(tmp, { recursive: true, force: true });
console.log("\nAll " + pass + " core checks passed.");
