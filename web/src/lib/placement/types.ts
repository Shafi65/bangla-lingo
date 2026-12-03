// Placement test data shapes. Mirrors content/placement/{items,config}.json (checked by
// content/scripts/validate-placement.mjs). Pure types: safe to import anywhere.
import type {
  FillBlankExercise,
  ListenMeaningExercise,
  ListenSelectExercise,
  ReadingExercise,
  ScriptRecognizeExercise,
  SelectTranslationExercise,
} from "../types";

/** Level bands, lowest first. A0 = alphabet, A1 = Units 1–5, A2a = 6–10, A2b = 11–12, B1 = intermediate. */
export const BANDS = ["A0", "A1", "A2a", "A2b", "B1"] as const;
export type Band = (typeof BANDS)[number];

export const SKILLS = ["listening", "reading-script", "vocabulary", "grammar"] as const;
export type Skill = (typeof SKILLS)[number];

/** Score groups: reading covers both script reading and vocabulary (both are read in script). */
export const GROUPS = ["listening", "reading", "grammar"] as const;
export type Group = (typeof GROUPS)[number];

/** Exercise types a placement item may use (choice only; nothing typed). */
export type PlacementExercise =
  | SelectTranslationExercise
  | ListenSelectExercise
  | ScriptRecognizeExercise
  | ListenMeaningExercise
  | FillBlankExercise
  | ReadingExercise;

export interface PlacementItem {
  id: string;
  band: Band;
  skill: Skill;
  /** Course unit the item draws on. */
  unit: string;
  /** The construction or task it checks. */
  target: string;
  exercise: PlacementExercise;
}

export interface ItemBank {
  version: 1;
  items: PlacementItem[];
  /** The reading check (content/placement/reading-probe.json), when present. */
  reader?: ReaderProbe;
}

// ---------------------------------------------------------------------------
// Reading check (heritage-reader probes)

export interface BnLine {
  bn: string;
  tr: string;
  en: string;
}

export interface ProbeQuestion {
  id: string;
  question: string;
  options: string[];
  answer: number;
}

export type PassageKind = "everyday" | "formal";

export interface ProbePassage {
  id: string;
  kind: PassageKind;
  /** What the text is, in English (shown above it). */
  context: string;
  /** Chat sender, for a message. */
  sender?: BnLine;
  lines: BnLine[];
  questions: ProbeQuestion[];
}

export interface VocabItem {
  id: string;
  bn: string;
  tr: string;
  en: string;
  /** Frequency band of a real word. */
  band?: "high" | "mid" | "low";
  /** A made-up word (catches guessing). */
  fake?: true;
  /** Meaning check for a real word the learner says they know. */
  check?: { options: string[]; answer: number };
}

export interface ReaderProbe {
  version: 1;
  passages: ProbePassage[];
  vocab: VocabItem[];
}

export type VocabAnswer = "know" | "unsure" | "no";

export type ReaderStep =
  | { kind: "read"; passage: string }
  | { kind: "question"; passage: string; question: number }
  | { kind: "vocab"; item: string }
  | { kind: "check"; item: string };

export interface ReaderState {
  steps: ReaderStep[];
  index: number;
  /** Milliseconds from showing a passage to "Done reading", by passage id. */
  readMs: Record<string, number>;
  /** Question id -> right. */
  answers: Record<string, boolean>;
  vocab: Record<string, VocabAnswer>;
  /** Meaning checks: vocab id -> right. */
  checks: Record<string, boolean>;
  /** The meaning checks have been appended (after the last word). */
  checksAdded: boolean;
  /** The learner stopped during the reading check. */
  stopped?: boolean;
}

export interface PassageResult {
  id: string;
  kind: PassageKind;
  words: number;
  ms: number | null;
  /** "ok": timed; "too-fast" / "too-slow": outside the plausible window, so no rate; "missing": not read. */
  timing: "ok" | "too-fast" | "too-slow" | "missing";
  /** Words per minute, when the time is plausible. */
  wpm: number | null;
  correct: number;
  total: number;
  /** The rate used for routing: wpm when enough questions are right, else 0; null when not timed. */
  rate: number | null;
}

export interface VocabResult {
  /** Estimated share of the real words known, 0..1 (null until every word is answered). */
  score: number | null;
  hitRate: number;
  falseAlarmRate: number;
  checked: number;
  verified: number;
  answered: number;
  total: number;
}

export interface ReaderSummary {
  everyday: PassageResult | null;
  formal: PassageResult | null;
  vocab: VocabResult;
  stopped: boolean;
}

/** One position in a stage: an item of this group (and skill, if given) at this band. */
export interface Slot {
  group: Group;
  band?: Band;
  skill?: Skill;
}

export type BlockId = "A" | "B" | "C";

export interface BackgroundOption {
  id: string;
  label: string;
}
export interface BackgroundQuestion {
  id: string;
  text: string;
  options: BackgroundOption[];
}

/** Answers to the background questions, by question id. */
export type Background = Readonly<Record<string, string | undefined>>;

/** Matches when every listed question's answer is one of the listed values. */
export type BackgroundRule = Readonly<Record<string, readonly string[]>>;

export interface PlacementConfig {
  version: 1;
  bands: { id: Band; label: string; startUnit?: string }[];
  skills: Record<Skill, Group>;
  stages: {
    scriptCheck: { slots: Slot[] };
    routing: { slots: Slot[]; cuts: { maxCorrect: number; block: BlockId }[] };
    blocks: Record<BlockId, { band: Band }>;
    blockSlots: Slot[];
    /** After the block: total of routing + block correct decides the final stage's band. */
    final: Record<BlockId, { maxTotal: number; band: Band }[]>;
  };
  earlyStop: {
    bottom: { maxRoutingCorrect: number; maxRoutingListeningCorrect: number };
    top: { block: BlockId; minTotal: number };
  };
  scoring: { passRatio: number; minItems: number };
  routes: {
    /** Checked first. Thresholds are estimates. */
    heritageReader?: {
      listeningAtLeast: Band;
      readingAtLeast: Band;
      formalWpmBelow: number;
      vocabScoreBelow: number;
      startUnit: string;
    };
    intermediate: { grammarAtLeast: Band; readingAtLeast: Band };
    fastLane: { listeningAtLeast: Band; readingBelow: Band };
  };
  /** The reading check: who gets it and how it is scored (all thresholds are estimates). */
  readerProbe?: {
    runWhen: { background: BackgroundRule[]; listeningAtLeast: Band; readingAtLeast: Band };
    timing: { maxPlausibleWpm: number; maxReadSeconds: number };
    passages: { minCorrectToCountRate: number };
    vocab: { notSureCredit: number; meaningCheckSample: number };
  };
  background: {
    questions: BackgroundQuestion[];
    scriptCheckWhen: BackgroundRule;
    heritageWhen: BackgroundRule;
    varietyNoteWhen: BackgroundRule;
  };
}

export type StageId = "script" | "routing" | "block" | "final";

export interface AnswerRecord {
  itemId: string;
  band: Band;
  skill: Skill;
  group: Group;
  stage: StageId;
  correct: boolean;
  /** "I don't know" (scored as wrong). */
  skipped?: boolean;
}

export type StopReason = "complete" | "early-bottom" | "early-top" | "user";

export interface SessionState {
  seed: number;
  /** "reader": the reading check, after the adaptive stages (see reader.ts). */
  stage: StageId | "reader" | "done";
  /** Item ids of the current stage, in order. */
  queue: string[];
  index: number;
  answers: AnswerRecord[];
  /** Every item id shown so far (never repeated). */
  used: string[];
  block?: BlockId;
  finalBand?: Band;
  stopReason?: StopReason;
  /** Slots that had to borrow an item from another band (a thin bank). */
  fallbacks: number;
  /** The background matched a readerProbe.runWhen.background rule. */
  readerByBackground?: boolean;
  reader?: ReaderState;
  /** Why the adaptive stages ended, kept while the reading check runs. */
  pendingStop?: StopReason;
}

/** The course as the placement needs it: units in course order. */
export interface PlacementUnit {
  id: string;
  title: string;
  track: "main" | "script";
  level: "beginner" | "intermediate";
  /** "reading" for Reading-track units: never a placement start, never marked done by placement. */
  strand?: "reading";
  lessons: string[];
}

export interface GroupResult {
  group: Group;
  correct: number;
  total: number;
  /** Highest band passed (≥ passRatio of at least minItems items), or null. */
  level: Band | null;
  byBand: Partial<Record<Band, { correct: number; total: number }>>;
}

export type RouteKind = "start" | "alphabet" | "fast-lane" | "standard" | "intermediate" | "heritage-reader";

export interface Placement {
  route: RouteKind;
  /** What the learner is placed at, in plain words. */
  kind: "alphabet" | "beginner" | "intermediate" | "reader";
  startUnitId: string;
  startLessonId: string;
  /** e.g. "Unit 6: At the bazaar". */
  startLabel: string;
  /** Lessons to mark as done when the learner accepts. */
  completeLessonIds: string[];
  explanation: string;
  notes: string[];
  groups: GroupResult[];
  bySkill: Record<Skill, { correct: number; total: number }>;
  heritage: boolean;
  partial: boolean;
  answered: number;
  /** Reading-check results, when it ran. */
  reader?: ReaderSummary;
  /** For the heritage-reader route: the main-path placement, offered as the alternative. */
  alternative?: Placement;
}
