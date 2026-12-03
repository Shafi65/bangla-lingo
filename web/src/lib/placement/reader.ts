// The reading check (heritage-reader probes). Pure functions only: the UI measures time and
// passes milliseconds in. Runs after the adaptive stages for some learners (see shouldRunReader):
//
//   everyday passage: silent read (timed) -> 3 meaning questions with the text hidden
//   formal passage:   silent read (timed) -> 3 meaning questions with the text hidden
//   formal-word check: 24 words, real and made-up, "I know this / Not sure / Don't know"
//   meaning check:    a sample of the real words answered "I know this"
//
// Thresholds live in content/placement/config.json (readerProbe, routes.heritageReader); they are
// first estimates.
import { BANDS } from "./types";
import type {
  Band,
  BnLine,
  PassageResult,
  PlacementConfig,
  ProbePassage,
  ReaderProbe,
  ReaderState,
  ReaderStep,
  ReaderSummary,
  VocabAnswer,
  VocabItem,
  VocabResult,
} from "./types";

type ReaderCfg = NonNullable<PlacementConfig["readerProbe"]>;

const bandAt = (b: Band | null | undefined) => (b ? BANDS.indexOf(b) : -1);

/** Words in a text, split as the content tools do (punctuation is not a word). */
export function countWords(lines: readonly Pick<BnLine, "bn">[]): number {
  return lines.reduce(
    (n, l) =>
      n +
      l.bn
        .normalize("NFC")
        .replace(/[।॥?!,.;:"“”'‘’()—–]/g, " ")
        .split(/\s+/)
        .filter(Boolean).length,
    0,
  );
}

/** Words per minute for `words` read in `ms` milliseconds. */
export const wpmOf = (words: number, ms: number): number => (words * 60000) / ms;

/**
 * Is a read time plausible? Faster than maxPlausibleWpm (under words / maxPlausibleWpm minutes) or
 * longer than maxReadSeconds is discarded: the learner skimmed, or left the screen.
 */
export function timeReading(
  words: number,
  ms: number | null | undefined,
  timing: ReaderCfg["timing"],
): { timing: PassageResult["timing"]; wpm: number | null } {
  if (ms === null || ms === undefined || !Number.isFinite(ms)) return { timing: "missing", wpm: null };
  const floorMs = (words / timing.maxPlausibleWpm) * 60000;
  if (ms <= 0 || ms < floorMs) return { timing: "too-fast", wpm: null };
  if (ms > timing.maxReadSeconds * 1000) return { timing: "too-slow", wpm: null };
  return { timing: "ok", wpm: wpmOf(words, ms) };
}

export function passageResult(p: ProbePassage, st: Pick<ReaderState, "readMs" | "answers">, rc: ReaderCfg): PassageResult {
  const words = countWords(p.lines);
  const ms = st.readMs[p.id] ?? null;
  const t = timeReading(words, ms, rc.timing);
  const correct = p.questions.filter((q) => st.answers[q.id] === true).length;
  const asked = p.questions.filter((q) => st.answers[q.id] !== undefined).length;
  const understood = correct >= rc.passages.minCorrectToCountRate;
  // No rate when the time is outside the window or the questions weren't all answered (stopped);
  // a read without enough understanding counts as rate 0.
  let rate: number | null = null;
  if (t.wpm !== null && asked === p.questions.length) rate = understood ? t.wpm : 0;
  return { id: p.id, kind: p.kind, words, ms, timing: t.timing, wpm: t.wpm, correct, total: p.questions.length, rate };
}

/**
 * Formal-word score with a correction for guessing (yes/no vocabulary testing):
 * hit rate h on real words, false-alarm rate f on made-up words, score = (h − f) / (1 − f), clamped
 * to 0..1. "Not sure" counts notSureCredit of a "know". The "know" answers on real words are scaled
 * by the share right in the meaning check (when any were checked).
 */
export function scoreVocab(
  items: readonly VocabItem[],
  st: Pick<ReaderState, "vocab" | "checks">,
  vc: ReaderCfg["vocab"],
): VocabResult {
  const real = items.filter((v) => !v.fake);
  const fakes = items.filter((v) => v.fake);
  const count = (list: readonly VocabItem[], a: VocabAnswer) => list.filter((v) => st.vocab[v.id] === a).length;
  const checkedIds = real.filter((v) => st.checks[v.id] !== undefined);
  const verified = checkedIds.filter((v) => st.checks[v.id]).length;
  const trust = checkedIds.length ? verified / checkedIds.length : 1;
  const hitRate = real.length ? (count(real, "know") * trust + count(real, "unsure") * vc.notSureCredit) / real.length : 0;
  const falseAlarmRate = fakes.length ? (count(fakes, "know") + count(fakes, "unsure") * vc.notSureCredit) / fakes.length : 0;
  const answered = items.filter((v) => st.vocab[v.id] !== undefined).length;
  const complete = items.length > 0 && answered === items.length;
  const score = !complete ? null : falseAlarmRate >= 1 ? 0 : Math.min(1, Math.max(0, (hitRate - falseAlarmRate) / (1 - falseAlarmRate)));
  return { score, hitRate, falseAlarmRate, checked: checkedIds.length, verified, answered, total: items.length };
}

const passageOf = (probe: ReaderProbe, kind: "everyday" | "formal") => probe.passages.find((p) => p.kind === kind);

/** The steps before the meaning check: both passages (everyday first), then the words in a seeded order. */
export function initReader(probe: ReaderProbe, rand: () => number): ReaderState {
  const steps: ReaderStep[] = [];
  for (const kind of ["everyday", "formal"] as const) {
    const p = passageOf(probe, kind);
    if (!p) continue;
    steps.push({ kind: "read", passage: p.id });
    p.questions.forEach((_, i) => steps.push({ kind: "question", passage: p.id, question: i }));
  }
  const words = [...probe.vocab];
  for (let i = words.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [words[i], words[j]] = [words[j], words[i]];
  }
  for (const v of words) steps.push({ kind: "vocab", item: v.id });
  return { steps, index: 0, readMs: {}, answers: {}, vocab: {}, checks: {}, checksAdded: false };
}

export type ReaderInput = { kind: "read"; ms: number } | { kind: "choice"; correct: boolean } | { kind: "vocab"; answer: VocabAnswer };

/** Record the input for the current step and move on. Inputs that don't fit the step are ignored. */
export function stepReader(st: ReaderState, probe: ReaderProbe, rc: ReaderCfg, input: ReaderInput, rand: () => number): ReaderState {
  const step = st.steps[st.index];
  if (!step) return st;
  let next: ReaderState;
  if (step.kind === "read" && input.kind === "read") next = { ...st, readMs: { ...st.readMs, [step.passage]: input.ms } };
  else if (step.kind === "question" && input.kind === "choice") {
    const q = probe.passages.find((p) => p.id === step.passage)?.questions[step.question];
    if (!q) return st;
    next = { ...st, answers: { ...st.answers, [q.id]: input.correct } };
  } else if (step.kind === "vocab" && input.kind === "vocab") next = { ...st, vocab: { ...st.vocab, [step.item]: input.answer } };
  else if (step.kind === "check" && input.kind === "choice") next = { ...st, checks: { ...st.checks, [step.item]: input.correct } };
  else return st;
  next = { ...next, index: st.index + 1 };
  if (next.index >= next.steps.length && !next.checksAdded) {
    // Meaning check on a sample of the real words answered "I know this".
    const known = next.steps
      .filter((s): s is Extract<ReaderStep, { kind: "vocab" }> => s.kind === "vocab")
      .map((s) => probe.vocab.find((v) => v.id === s.item))
      .filter((v): v is VocabItem => !!v && !v.fake && !!v.check && next.vocab[v.id] === "know");
    const pool = [...known];
    const sample: VocabItem[] = [];
    while (pool.length && sample.length < rc.vocab.meaningCheckSample) sample.push(pool.splice(Math.floor(rand() * pool.length), 1)[0]);
    next = { ...next, checksAdded: true, steps: [...next.steps, ...sample.map((v) => ({ kind: "check" as const, item: v.id }))] };
  }
  return next;
}

export const readerFinished = (st: ReaderState): boolean => st.checksAdded && st.index >= st.steps.length;

export function summarizeReader(st: ReaderState, probe: ReaderProbe, rc: ReaderCfg): ReaderSummary {
  const ev = passageOf(probe, "everyday");
  const fo = passageOf(probe, "formal");
  return {
    everyday: ev ? passageResult(ev, st, rc) : null,
    formal: fo ? passageResult(fo, st, rc) : null,
    vocab: scoreVocab(probe.vocab, st, rc.vocab),
    stopped: !!st.stopped,
  };
}

/**
 * Should the reading check run? The learner reads the script (reading ≥ runWhen.readingAtLeast) and
 * either grew up hearing Bengali (a background rule matched) or listened well (≥ runWhen.listeningAtLeast).
 */
export function shouldRunReader(
  levels: { listening: Band | null; reading: Band | null },
  byBackground: boolean,
  rc: ReaderCfg | undefined,
  probe: ReaderProbe | undefined,
): boolean {
  if (!rc || !probe || !probe.passages.length) return false;
  if (bandAt(levels.reading) < bandAt(rc.runWhen.readingAtLeast)) return false;
  return byBackground || bandAt(levels.listening) >= bandAt(rc.runWhen.listeningAtLeast);
}

/** Which heritage-reader signals fired: slow formal reading and/or low formal-word score. */
export function readerSignals(
  levels: { listening: Band | null; reading: Band | null },
  r: ReaderSummary,
  hr: NonNullable<PlacementConfig["routes"]["heritageReader"]>,
): { fires: boolean; slow: boolean; words: boolean } {
  const slow = r.formal?.rate !== null && r.formal?.rate !== undefined && r.formal.rate < hr.formalWpmBelow;
  const words = r.vocab.score !== null && r.vocab.score < hr.vocabScoreBelow;
  const strong = bandAt(levels.listening) >= bandAt(hr.listeningAtLeast) && bandAt(levels.reading) >= bandAt(hr.readingAtLeast);
  return { fires: strong && (slow || words), slow, words };
}
