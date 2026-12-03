// Coming back after a gap: what covers missed days (freezes, the weekend pass), the 48-hour
// earn-back for a streak that slipped anyway, and the home-page line for returning learners
// (welcome back, or a "fresh start" day such as a Monday or Pohela Boishakh).
//
// Everything here is pure: callers pass progress, game state and today's local day key.
import { streakEnd, type ProgressState } from "../progress";
import { addDays, dayGap, freezesHeld, type GameState } from "./engine";

/** A streak this long or longer can be earned back. */
export const EARN_BACK_MIN_STREAK = 3;
/** At most this many uncovered missed days (so the learner is back within 48 hours). */
export const EARN_BACK_MAX_MISSED = 2;
/** One earn-back per this many days, so it stays a rescue and not a habit. */
export const EARN_BACK_COOLDOWN = 30;
/** Bonus coins for earning a streak back. */
export const EARN_BACK_COINS = 10;

/** 0 = Sunday ... 6 = Saturday, for a YYYY-MM-DD key (calendar day, no time zone involved). */
export function weekday(key: string): number {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}
const isWeekend = (key: string) => {
  const w = weekday(key);
  return w === 0 || w === 6;
};

export interface CoverPlan {
  /** Missed days the weekend pass covers. */
  weekend: string[];
  /** Missed days to cover with held freezes. */
  freeze: string[];
  /** Missed days nothing covers (non-empty = the streak is lost unless earned back). */
  uncovered: string[];
}

const NONE: CoverPlan = Object.freeze({ weekend: [], freeze: [], uncovered: [] }) as CoverPlan;

/** The missed days between the streak's end and today (yesterday included, today excluded). */
export function missedDays(p: ProgressState, today: string): string[] {
  const end = streakEnd(p);
  if (!end || p.streak <= 0) return [];
  const gap = dayGap(end, today) - 1;
  if (gap < 1 || gap > 400) return [];
  const frozen = new Set(p.frozen ?? []);
  const out: string[] = [];
  for (let i = 1; i <= gap; i++) {
    const d = addDays(end, i);
    if (!frozen.has(d)) out.push(d);
  }
  return out;
}

/**
 * How the missed days would be covered. Freezes are only used when they can cover every day the
 * weekend pass doesn't; otherwise nothing is spent and those days are "uncovered".
 */
export function coverPlan(p: ProgressState, g: GameState, today: string): CoverPlan {
  const missed = missedDays(p, today);
  if (!missed.length) return NONE;
  const until = g.weekendUntil;
  const weekend = until ? missed.filter((d) => isWeekend(d) && d <= until) : [];
  const rest = missed.filter((d) => !weekend.includes(d));
  if (rest.length <= freezesHeld(g)) return { weekend, freeze: rest, uncovered: [] };
  return { weekend, freeze: [], uncovered: rest };
}

export interface EarnBackOffer {
  /** Every missed day; freezing them all restores the streak. */
  days: string[];
  /** The streak that slipped. */
  streak: number;
}

/**
 * A lost streak can be earned back by finishing one lesson or practice today, when it was at least
 * EARN_BACK_MIN_STREAK days long, at most EARN_BACK_MAX_MISSED days went uncovered, and no
 * earn-back was used in the last EARN_BACK_COOLDOWN days.
 */
export function earnBackOffer(p: ProgressState, g: GameState, today: string): EarnBackOffer | null {
  if (p.streak < EARN_BACK_MIN_STREAK) return null;
  if (g.earnBackDay && dayGap(g.earnBackDay, today) < EARN_BACK_COOLDOWN) return null;
  const plan = coverPlan(p, g, today);
  if (!plan.uncovered.length || plan.uncovered.length > EARN_BACK_MAX_MISSED) return null;
  return { days: missedDays(p, today), streak: p.streak };
}

// ------------------------------------------------------------------ the home-page line

export type FreshStart =
  | { kind: "ekushe" }
  | { kind: "boishakh" }
  | { kind: "anniversary"; years: number }
  | { kind: "month" }
  | { kind: "monday" };

/**
 * A "fresh start" day: a date that feels like a new beginning, which makes starting again easier.
 * Most meaningful first. `startDay` = the day the learner began (YYYY-MM-DD), if known.
 */
export function freshStart(today: string, startDay?: string | null): FreshStart | null {
  const md = today.slice(5);
  if (md === "02-21") return { kind: "ekushe" };
  if (md === "04-14") return { kind: "boishakh" };
  if (startDay && startDay.slice(5) === md && startDay < today) {
    const years = Number(today.slice(0, 4)) - Number(startDay.slice(0, 4));
    if (years > 0) return { kind: "anniversary", years };
  }
  if (today.endsWith("-01")) return { kind: "month" };
  if (weekday(today) === 1) return { kind: "monday" };
  return null;
}

export type Comeback =
  | { kind: "earn-back"; streak: number; missed: number }
  | { kind: "welcome-back"; away: number }
  | { kind: "fresh-start"; day: FreshStart };

/** Learners away this many days or more get a welcome back. */
export const WELCOME_BACK_DAYS = 3;

/** The one line the home page shows a returning learner today, if any. */
export function comeback(p: ProgressState, g: GameState, today: string, startDay?: string | null): Comeback | null {
  if (!p.lastActiveDate) return null; // brand-new learners have the intro instead
  if (dayGap(p.lastActiveDate, today) <= 0) return null; // already practised today: no nudging
  const offer = earnBackOffer(p, g, today);
  if (offer) return { kind: "earn-back", streak: offer.streak, missed: coverPlan(p, g, today).uncovered.length };
  const away = dayGap(p.lastActiveDate, today);
  const alive = streakEnd(p) !== null && dayGap(streakEnd(p)!, today) <= 1;
  if (away >= WELCOME_BACK_DAYS && !alive) {
    return { kind: "welcome-back", away };
  }
  // The "streak ends at midnight" line already speaks to learners whose streak is alive.
  const end = streakEnd(p);
  if (end && dayGap(end, today) === 1 && p.streak > 0) return null;
  const day = freshStart(today, startDay);
  return day ? { kind: "fresh-start", day } : null;
}
