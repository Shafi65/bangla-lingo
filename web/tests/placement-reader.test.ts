import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  answerCurrent,
  answerReader,
  createSession,
  currentReaderStep,
  placeLearner,
  progressOf,
  stopSession,
} from "@/lib/placement/engine";
import { isReaderProbe } from "@/lib/placement/parse";
import { countWords, passageResult, scoreVocab, shouldRunReader, timeReading, wpmOf } from "@/lib/placement/reader";
import type {
  Background,
  ItemBank,
  PlacementConfig,
  PlacementUnit,
  ReaderProbe,
  ReaderState,
  SessionState,
  VocabAnswer,
  VocabItem,
} from "@/lib/placement/types";

const dir = path.resolve(import.meta.dirname, "..", "..", "content", "placement");
const items = JSON.parse(fs.readFileSync(path.join(dir, "items.json"), "utf8")) as ItemBank;
const probe = JSON.parse(fs.readFileSync(path.join(dir, "reading-probe.json"), "utf8")) as ReaderProbe;
const cfg = JSON.parse(fs.readFileSync(path.join(dir, "config.json"), "utf8")) as PlacementConfig;
const rc = cfg.readerProbe!;
const bank: ItemBank = { ...items, reader: probe };

const L = (id: string, n = 2) => Array.from({ length: n }, (_, i) => `${id}-l${i + 1}`);
const units: PlacementUnit[] = [
  { id: "u01-basics", title: "Basics", track: "main", level: "beginner", lessons: L("u01") },
  { id: "s01-vowels", title: "Script: Vowels", track: "script", level: "beginner", lessons: L("s01") },
  { id: "u02-pronouns", title: "People", track: "main", level: "beginner", lessons: L("u02") },
  { id: "u06-bazaar", title: "At the bazaar", track: "main", level: "beginner", lessons: L("u06") },
  { id: "u11-plans", title: "Plans", track: "main", level: "beginner", lessons: L("u11") },
  { id: "i01-catching-up", title: "Catching up", track: "main", level: "intermediate", lessons: L("i01") },
  { id: "r01-signs", title: "Signs and notices", track: "main", level: "intermediate", strand: "reading", lessons: L("r01") },
];

const SHAFI: Background = { homeUse: "daily", homeVariety: "standard", readScript: "slowly", goal: "reading" };
const NON_HERITAGE: Background = { homeUse: "never", homeVariety: "none", readScript: "yes" };

const everyday = probe.passages.find((p) => p.kind === "everyday")!;
const formal = probe.passages.find((p) => p.kind === "formal")!;
const msFor = (words: number, wpm: number) => (words * 60000) / wpm;

/** Answer the adaptive stages with `decide(band, skill)` until the reading check or the end. */
function runMain(bg: Background, decide: (band: string, skill: string) => boolean, seed = 7): SessionState {
  let s = createSession(bank, cfg, bg, seed);
  for (let guard = 0; s.stage !== "done" && s.stage !== "reader" && guard < 100; guard++) {
    const it = bank.items.find((i) => i.id === s.queue[s.index])!;
    s = answerCurrent(s, bank, cfg, decide(it.band, it.skill));
  }
  return s;
}

interface ReadPlan {
  everydayWpm: number;
  formalWpm: number;
  everydayRight?: number;
  formalRight?: number;
  vocab: (v: VocabItem) => VocabAnswer;
  checksRight?: boolean;
}
/** Drive the reading check to the end. */
function runReader(s: SessionState, plan: ReadPlan): SessionState {
  const right = { [everyday.id]: plan.everydayRight ?? 3, [formal.id]: plan.formalRight ?? 3 };
  for (let guard = 0; s.stage === "reader" && guard < 100; guard++) {
    const step = currentReaderStep(s)!;
    if (step.kind === "read") {
      const p = step.passage === everyday.id ? everyday : formal;
      s = answerReader(s, bank, cfg, { kind: "read", ms: msFor(countWords(p.lines), p === everyday ? plan.everydayWpm : plan.formalWpm) });
    } else if (step.kind === "question") s = answerReader(s, bank, cfg, { kind: "choice", correct: step.question < right[step.passage] });
    else if (step.kind === "vocab") s = answerReader(s, bank, cfg, { kind: "vocab", answer: plan.vocab(probe.vocab.find((v) => v.id === step.item)!) });
    else s = answerReader(s, bank, cfg, { kind: "choice", correct: plan.checksRight ?? true });
  }
  return s;
}
const honest = (v: VocabItem): VocabAnswer => (v.fake ? "no" : "know");

describe("reading-check content", () => {
  it("parses with the app's guard; passages are 60–90 words; 18 real words + 6 made-up", () => {
    expect(isReaderProbe(probe)).toBe(true);
    for (const p of probe.passages) {
      expect(countWords(p.lines)).toBeGreaterThanOrEqual(60);
      expect(countWords(p.lines)).toBeLessThanOrEqual(90);
      expect(p.questions).toHaveLength(3);
    }
    expect(probe.vocab.filter((v) => !v.fake)).toHaveLength(18);
    expect(probe.vocab.filter((v) => v.fake)).toHaveLength(6);
  });
});

describe("timing maths", () => {
  it("words per minute", () => {
    expect(wpmOf(60, 60000)).toBe(60);
    expect(wpmOf(67, 30000)).toBeCloseTo(134);
    expect(countWords([{ bn: "আমি, তুমি। সে?" }, { bn: "ভবন কর্তৃপক্ষ" }])).toBe(5);
  });
  it("discards reads faster than 400 wpm or longer than 5 minutes", () => {
    const t = rc.timing;
    expect(timeReading(100, 15000, t)).toEqual({ timing: "ok", wpm: 400 }); // exactly the floor
    expect(timeReading(100, 14999, t)).toEqual({ timing: "too-fast", wpm: null });
    expect(timeReading(100, 0, t).timing).toBe("too-fast");
    expect(timeReading(100, 300000, t).timing).toBe("ok");
    expect(timeReading(100, 300001, t)).toEqual({ timing: "too-slow", wpm: null });
    expect(timeReading(100, undefined, t).timing).toBe("missing");
  });
  it("a rate counts only with enough questions right; otherwise 0; untimed reads have no rate", () => {
    const qs = formal.questions.map((q) => q.id);
    const n = countWords(formal.lines);
    const st = (ms: number, right: number): Pick<ReaderState, "readMs" | "answers"> => ({
      readMs: { [formal.id]: ms },
      answers: Object.fromEntries(qs.map((id, i) => [id, i < right])),
    });
    expect(passageResult(formal, st(msFor(n, 45), 3), rc).rate).toBeCloseTo(45);
    expect(passageResult(formal, st(msFor(n, 45), 2), rc).rate).toBeCloseTo(45);
    expect(passageResult(formal, st(msFor(n, 45), 1), rc)).toMatchObject({ rate: 0, correct: 1 });
    expect(passageResult(formal, st(100, 3), rc)).toMatchObject({ timing: "too-fast", wpm: null, rate: null });
    // stopped before the questions: no rate yet
    expect(passageResult(formal, { readMs: { [formal.id]: msFor(n, 45) }, answers: {} }, rc).rate).toBeNull();
  });
});

describe("formal-word scoring with made-up words", () => {
  const all = (pick: (v: VocabItem) => VocabAnswer) => Object.fromEntries(probe.vocab.map((v) => [v.id, pick(v)]));
  const real = probe.vocab.filter((v) => !v.fake);
  const fakes = probe.vocab.filter((v) => v.fake);
  it("honest and right: 100%", () => {
    expect(scoreVocab(probe.vocab, { vocab: all(honest), checks: {} }, rc.vocab).score).toBe(1);
  });
  it("saying 'I know this' to everything scores 0 (every made-up word claimed)", () => {
    expect(scoreVocab(probe.vocab, { vocab: all(() => "know"), checks: {} }, rc.vocab).score).toBe(0);
  });
  it("claimed made-up words pull the score down (guess penalty)", () => {
    const known = new Set(real.slice(0, 12).map((v) => v.id));
    const claimed = new Set(fakes.slice(0, 3).map((v) => v.id));
    const pick = (v: VocabItem): VocabAnswer => (known.has(v.id) || claimed.has(v.id) ? "know" : "no");
    const r = scoreVocab(probe.vocab, { vocab: all(pick), checks: {} }, rc.vocab);
    expect(r.hitRate).toBeCloseTo(12 / 18);
    expect(r.falseAlarmRate).toBeCloseTo(0.5);
    expect(r.score).toBeCloseTo((12 / 18 - 0.5) / 0.5); // 0.33, against 0.67 without the false alarms
    const clean = scoreVocab(probe.vocab, { vocab: all((v) => (known.has(v.id) ? "know" : "no")), checks: {} }, rc.vocab);
    expect(clean.score).toBeCloseTo(12 / 18);
  });
  it("'Not sure' earns partial credit", () => {
    expect(scoreVocab(probe.vocab, { vocab: all((v) => (v.fake ? "no" : "unsure")), checks: {} }, rc.vocab).score).toBeCloseTo(rc.vocab.notSureCredit);
  });
  it("failed meaning checks scale the 'know' answers down", () => {
    const checks = Object.fromEntries(real.slice(0, 6).map((v, i) => [v.id, i < 3]));
    const r = scoreVocab(probe.vocab, { vocab: all(honest), checks }, rc.vocab);
    expect(r).toMatchObject({ checked: 6, verified: 3 });
    expect(r.score).toBeCloseTo(0.5);
  });
  it("no score until every word is answered", () => {
    expect(scoreVocab(probe.vocab, { vocab: { [real[0].id]: "know" }, checks: {} }, rc.vocab).score).toBeNull();
  });
});

describe("who gets the reading check", () => {
  it("needs reading ≥ A1, then heritage background or listening ≥ A2b", () => {
    expect(shouldRunReader({ listening: "A1", reading: "A1" }, true, rc, probe)).toBe(true);
    expect(shouldRunReader({ listening: "A2b", reading: "A1" }, false, rc, probe)).toBe(true);
    expect(shouldRunReader({ listening: "A2a", reading: "A2b" }, false, rc, probe)).toBe(false);
    expect(shouldRunReader({ listening: "B1", reading: null }, true, rc, probe)).toBe(false); // can't read: fast lane
    expect(shouldRunReader({ listening: "B1", reading: "A2a" }, true, rc, undefined)).toBe(false); // no content
  });
  it("Sylheti or other home varieties count when Bengali is heard at home", () => {
    const s = createSession(bank, cfg, { homeUse: "sometimes", homeVariety: "sylheti", readScript: "yes" }, 1);
    expect(s.readerByBackground).toBe(true);
    expect(createSession(bank, cfg, NON_HERITAGE, 1).readerByBackground).toBeUndefined();
  });
  it("without the probe file the test is unchanged", () => {
    let s = createSession(items, cfg, SHAFI, 3);
    for (let g = 0; s.stage !== "done" && g < 100; g++) s = answerCurrent(s, items, cfg, true);
    expect(s.stage).toBe("done");
    expect(s.reader).toBeUndefined();
  });
});

describe("reading-check flow", () => {
  it("passages first (read, then 3 questions with the text hidden), then 24 words, then meaning checks", () => {
    const s = runMain(SHAFI, () => true);
    expect(s.stage).toBe("reader");
    const kinds = s.reader!.steps.map((x) => x.kind);
    expect(kinds.slice(0, 8)).toEqual(["read", "question", "question", "question", "read", "question", "question", "question"]);
    expect(kinds.filter((k) => k === "vocab")).toHaveLength(24);
    expect(kinds).not.toContain("check"); // added after the last word, from the "know" answers
    expect(progressOf(s, cfg)).toEqual({ answered: 16, expected: 16 + 32 + rc.vocab.meaningCheckSample });
    const done = runReader(s, { everydayWpm: 120, formalWpm: 40, vocab: honest });
    expect(done.reader!.steps.filter((x) => x.kind === "check")).toHaveLength(rc.vocab.meaningCheckSample);
    expect(done.stage).toBe("done");
    expect(done.stopReason).toBe("early-top");
    // the same seed and answers give the same meaning-check sample
    expect(runReader(runMain(SHAFI, () => true), { everydayWpm: 120, formalWpm: 40, vocab: honest }).reader!.steps).toEqual(done.reader!.steps);
  });
  it("only real words answered 'I know this' are meaning-checked", () => {
    const s = runReader(runMain(SHAFI, () => true), { everydayWpm: 120, formalWpm: 40, vocab: () => "know" });
    const checked = s.reader!.steps.filter((x) => x.kind === "check").map((x) => (x as { item: string }).item);
    expect(checked.every((id) => !probe.vocab.find((v) => v.id === id)!.fake)).toBe(true);
  });
  it("stopping during the reading check keeps the adaptive result whole", () => {
    let s = runMain(SHAFI, () => true);
    s = answerReader(s, bank, cfg, { kind: "read", ms: msFor(countWords(everyday.lines), 120) });
    s = stopSession(s);
    expect(s).toMatchObject({ stage: "done", stopReason: "early-top" });
    const p = placeLearner(s, SHAFI, units, cfg, probe);
    expect(p.partial).toBe(false);
    expect(p.reader!.stopped).toBe(true);
    expect(p.reader!.formal!.rate).toBeNull();
    expect(p.route).toBe("intermediate"); // no evidence for the reading route
  });
});

describe("routing", () => {
  it("Shafi: fluent listener, slow formal reading -> Reading track, main path offered", () => {
    const s = runReader(runMain(SHAFI, () => true), { everydayWpm: 130, formalWpm: 42, vocab: honest });
    const p = placeLearner(s, SHAFI, units, cfg, probe);
    expect(p.route).toBe("heritage-reader");
    expect(p.kind).toBe("reader");
    expect(p.startUnitId).toBe("r01-signs");
    expect(p.startLessonId).toBe("r01-l1");
    expect(p.startLabel).toBe("Reading 1: Signs and notices");
    expect(p.explanation).toMatch(/^You understand spoken Bengali well; reading speed/);
    expect(p.reader!.everyday!.wpm).toBeCloseTo(130);
    expect(p.reader!.formal!.wpm).toBeCloseTo(42);
    // The main-path result is the alternative; its marked lessons are kept, no reading lessons.
    expect(p.alternative!.route).toBe("intermediate");
    expect(p.alternative!.startLessonId).toBe("i01-l1");
    expect(p.completeLessonIds).toEqual(p.alternative!.completeLessonIds);
    expect(p.completeLessonIds).toContain("u01-l1");
    expect(p.completeLessonIds.some((id) => id.startsWith("r01"))).toBe(false);
  });
  it("fast formal reading but few formal words -> Reading track too", () => {
    const s = runReader(runMain(SHAFI, () => true), {
      everydayWpm: 150,
      formalWpm: 110,
      vocab: (v) => (v.fake ? "no" : v.band === "high" ? "know" : "no"),
    });
    const p = placeLearner(s, SHAFI, units, cfg, probe);
    expect(p.reader!.vocab.score).toBeCloseTo(1 / 3);
    expect(p.route).toBe("heritage-reader");
    expect(p.explanation).toMatch(/formal written words are your next step/);
  });
  it("a fast read without understanding counts as slow", () => {
    const s = runReader(runMain(SHAFI, () => true), { everydayWpm: 150, formalWpm: 150, formalRight: 1, vocab: honest });
    const p = placeLearner(s, SHAFI, units, cfg, probe);
    expect(p.reader!.formal!.rate).toBe(0);
    expect(p.route).toBe("heritage-reader");
  });
  it("strong reader with strong vocabulary -> intermediate, with the reading figures shown", () => {
    const s = runReader(runMain(NON_HERITAGE, () => true), { everydayWpm: 180, formalWpm: 120, vocab: honest });
    const p = placeLearner(s, NON_HERITAGE, units, cfg, probe);
    expect(p.route).toBe("intermediate");
    expect(p.reader!.formal!.wpm).toBeCloseTo(120);
    expect(p.reader!.vocab.score).toBe(1);
    expect(p.alternative).toBeUndefined();
  });
  it("non-heritage beginner: no reading check, Unit 1 as before", () => {
    const s = runMain(NON_HERITAGE, () => false);
    expect(s).toMatchObject({ stage: "done", stopReason: "early-bottom" });
    expect(s.reader).toBeUndefined();
    const p = placeLearner(s, NON_HERITAGE, units, cfg, probe);
    expect(p.route).toBe("start");
    expect(p.startLessonId).toBe("u01-l1");
    expect(p.reader).toBeUndefined();
  });
  it("heritage non-reader: no reading check, fast lane to the script track", () => {
    const bg: Background = { homeUse: "daily", homeVariety: "sylheti", readScript: "no" };
    const s = runMain(bg, (_band, skill) => skill === "listening" || skill === "grammar");
    expect(s.stage).toBe("done");
    expect(s.reader).toBeUndefined();
    const p = placeLearner(s, bg, units, cfg, probe);
    expect(p.route).toBe("fast-lane");
    expect(p.startLessonId).toBe("s01-l1");
  });
  it("weak listening never goes to the Reading track, even with slow reading", () => {
    // heritage background runs the check, but listening only reaches A1
    const s = runReader(
      runMain(SHAFI, (band) => band === "A1"),
      { everydayWpm: 50, formalWpm: 30, vocab: () => "no" },
    );
    expect(s.reader).toBeDefined();
    const p = placeLearner(s, SHAFI, units, cfg, probe);
    expect(p.route).not.toBe("heritage-reader");
  });
  it("placement never marks Reading-track lessons done, wherever the unit sits", () => {
    const early: PlacementUnit[] = [...units.slice(0, 5), units[6], units[5]]; // r01 before i01
    const s = runReader(runMain(NON_HERITAGE, () => true), { everydayWpm: 180, formalWpm: 120, vocab: honest });
    const p = placeLearner(s, NON_HERITAGE, early, cfg, probe);
    expect(p.route).toBe("intermediate");
    expect(p.completeLessonIds.some((id) => id.startsWith("r01"))).toBe(false);
  });
});
