// Word rain: Bengali words fall like monsoon rain; type how each one sounds (its romanization)
// before it lands. A reading drill: you see only the script.
//
// Game design (levels by word length, fall speed rising with the level, score by letters × level)
// adapted from "word pluck" by Kailash Nadh (MIT; see THIRD_PARTY_NOTICES.md). Pure: no React, no DOM.
import { normalizeAnswer } from "../answers";
import { retrievability, type WordRecord } from "../review/scheduler";
import type { ReviewWord } from "../review/types";

export const RAIN_LIVES = 3;
/** Words cleared per level. */
export const PER_LEVEL = 6;
/** Fewest items needed to play. */
export const RAIN_MIN_WORDS = 6;

/** Longest romanization (letters) allowed at a level: short words first, like the original's tiers. */
export const maxLength = (level: number) => (level <= 2 ? 4 : level <= 4 ? 6 : level <= 6 ? 8 : Infinity);

/** Seconds a drop takes to fall the whole field: 9 s at level 1, 8% faster each level, never under 3.5 s. */
export const fallSeconds = (level: number) => Math.max(3.5, 9 * Math.pow(0.92, level - 1));

/** Seconds between new drops: 2.4 s at level 1, down to 1 s. */
export const spawnSeconds = (level: number) => Math.max(1, 2.4 - 0.18 * (level - 1));

export const levelFor = (cleared: number) => 1 + Math.floor(cleared / PER_LEVEL);

/** Points for clearing a word: its letters × the level. */
export const wordPoints = (w: Pick<ReviewWord, "tr">, level: number) => romanLetters(w.tr) * level;

/** Letters in a romanization, ignoring spaces and marks such as the nasal "~". */
/** A sound as plain letters: case, spaces and marks like "~" dropped. */
const sound = (tr: string) => normalizeAnswer(tr).replace(/[^a-z]/g, "");
export const romanLetters = (tr: string) => sound(tr).length;

/**
 * What can rain: learned words, weakest-remembered first, and learned letters too while the learner
 * knows few words. Multi-word phrases are left out (they don't fit on a drop or type quickly).
 */
export function rainPool(
  words: readonly ReviewWord[],
  learned: ReadonlySet<string>,
  memory: Readonly<Record<string, WordRecord>>,
  now: number,
): ReviewWord[] {
  const known = words.filter((w) => learned.has(w.id) && !normalizeAnswer(w.tr).includes(" ") && romanLetters(w.tr) > 0);
  const vocab = known.filter((w) => !w.letter);
  const pool = vocab.length >= 20 ? vocab : known;
  return pool.sort((a, b) => retrievability(memory[a.id], now) - retrievability(memory[b.id], now));
}

/**
 * The next word to drop at `level`: the first in `pool` (from `from`) that is short enough and not
 * already falling (same sound). Falls back to any word not falling. Returns its index or -1.
 */
export function pickDrop(pool: readonly ReviewWord[], from: number, level: number, falling: readonly ReviewWord[]): number {
  // A word clashes with a falling one if either sound starts the other ("ma" would pop before "mama").
  const busy = falling.map((w) => sound(w.tr));
  const free = (w: ReviewWord) => {
    const s = sound(w.tr);
    return busy.every((b) => !b.startsWith(s) && !s.startsWith(b));
  };
  for (const fits of [(w: ReviewWord) => romanLetters(w.tr) <= maxLength(level), () => true]) {
    for (let k = 0; k < pool.length; k++) {
      const i = (from + k) % pool.length;
      if (free(pool[i]) && fits(pool[i])) return i;
    }
  }
  return -1;
}

/** Does the typed text spell this word's sound? (Case, spaces and marks like "~" are ignored.) */
export const typedMatches = (typed: string, w: Pick<ReviewWord, "tr">) => {
  const t = sound(typed);
  return t.length > 0 && t === sound(w.tr);
};


/** Is the typed text the start of this word's sound? Used to highlight the drop being typed. */
export function typedPrefix(typed: string, w: Pick<ReviewWord, "tr">): boolean {
  const t = sound(typed);
  return t.length > 0 && sound(w.tr).startsWith(t);
}
