// "My Bangla year": a December look back, drawn as a story-sized picture to share.
// Pure: callers pass progress, word memory and the dates; no clock reads, no DOM.
import { earnedRecords, localDateKey, type ProgressState } from "../progress";
import type { WordMemoryState } from "../review/state";
import { bestStreak, learnedWordIds, type ProfileWord } from "./stats";

/** The card is offered from 1 December to 15 January (for the year just ended). */
export function yearCardYear(today: string): number | null {
  const [y, m, d] = today.split("-").map(Number);
  if (m === 12) return y;
  if (m === 1 && d <= 15) return y - 1;
  return null;
}

export interface YearWord {
  bn: string;
  tr: string;
  en: string;
}

export interface YearInReview {
  year: number;
  /** Lessons finished (most recently) during the year; placement-test passes excluded. */
  lessons: number;
  /** Words met so far (graded in review, or taught by a finished lesson). */
  words: number;
  bestStreak: number;
  xp: number;
  /** The best-remembered word (highest stability), if any word has been reviewed. */
  strongest: YearWord | null;
}

export function yearInReview(input: {
  year: number;
  progress: ProgressState;
  memory: WordMemoryState;
  words: readonly (ProfileWord & YearWord & { letter?: boolean })[];
  today: string;
}): YearInReview {
  const { year, progress, memory, words, today } = input;
  let lessons = 0;
  for (const rec of Object.values(earnedRecords(progress.completed))) {
    const t = Date.parse(rec.completedAt);
    if (!Number.isFinite(t)) continue;
    if (localDateKey(new Date(t)).startsWith(`${year}-`)) lessons++;
  }
  let strongest: YearWord | null = null;
  let best = 0;
  for (const w of words) {
    const r = memory.words[w.id];
    if (!r || w.letter || r.reps < 2 || r.stability <= best) continue;
    best = r.stability;
    strongest = { bn: w.bn, tr: w.tr, en: w.en };
  }
  return {
    year,
    lessons,
    words: learnedWordIds(words, memory, progress.completed).length,
    bestStreak: bestStreak(progress, today),
    xp: Math.max(0, Math.round(progress.xp)),
    strongest,
  };
}

/** A year with anything worth sharing. */
export const hasYear = (y: YearInReview) => y.lessons > 0 || y.words > 0;
