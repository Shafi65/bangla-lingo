// Coach lines for the end of a lesson: praise for the effort the learner put in (finishing, fixing
// mistakes, coming back), never for talent, plus a nod to why they are learning. App copy, not
// lesson content: no Bengali here, so nothing to check against the lexicon.
import { reasonLine } from "./onboarding/rules";
import type { Reason } from "./onboarding/storage";

export interface CoachInput {
  /** Share of answers right first time, 0..1. */
  accuracy: number;
  /** Streak after this run. */
  streak: number;
  /** This run started or grew the streak. */
  streakGrew: boolean;
  mode: "lesson" | "practice";
  reason?: Reason;
  /** Something stable for this run (lesson id), so the line doesn't flicker on re-render. */
  seed: string;
}

const PERFECT = [
  "Every answer right first time. That focus is paying off.",
  "A clean run. All that practice is showing.",
];
const FIXED = [
  "You worked through the tricky ones instead of skipping them. That's how words stick.",
  "Mistakes fixed along the way are the ones you'll remember.",
  "You kept at it when it got harder. That's the part that counts.",
];
const TOUGH = [
  "That was a hard one, and you finished it. It gets easier the second time.",
  "Tough lesson, and you saw it through. Come back to it tomorrow and feel the difference.",
];
const PRACTICE = [
  "Reviewing old words is the unglamorous work that makes them stay.",
  "Practice like this is what turns words you've met into words you know.",
];

function pick<T>(list: readonly T[], seed: string): T {
  let h = 0;
  for (const c of seed) h = (h * 31 + c.charCodeAt(0)) | 0;
  return list[Math.abs(h) % list.length];
}

/** The effort sentence for a finished run. */
export function effortLine(i: Omit<CoachInput, "reason">): string {
  if (i.streakGrew && i.streak >= 3 && i.streak % 7 !== 0 && i.accuracy >= 0.7 && i.accuracy < 1) {
    return `${i.streak} days in a row. Showing up is most of the work, and you keep doing it.`;
  }
  if (i.accuracy >= 1) return pick(PERFECT, i.seed);
  if (i.accuracy < 0.7) return pick(TOUGH, i.seed);
  if (i.mode === "practice") return pick(PRACTICE, i.seed);
  return pick(FIXED, i.seed);
}

/** Effort praise plus, when we know it, the learner's own reason for learning. */
export function coachLine(i: CoachInput): string {
  const why = reasonLine(i.reason);
  return why ? `${effortLine(i)} ${why}` : effortLine(i);
}
