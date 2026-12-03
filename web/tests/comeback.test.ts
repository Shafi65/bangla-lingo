// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  comeback,
  coverPlan,
  EARN_BACK_COINS,
  earnBackOffer,
  freshStart,
  missedDays,
  weekday,
} from "@/lib/game/comeback";
import { buy, emptyGame, mergeGame, sanitizeGame, WEEKEND_PASS_PRICE, type GameState } from "@/lib/game/engine";
import { applyStreakFreezes, readGame, redeemEarnBack, writeGame } from "@/lib/game/storage";
import { freezeNoticeText } from "@/components/game/GamePanel";
import { EMPTY_PROGRESS, progressStore, type ProgressState } from "@/lib/progress";

const p = (o: Partial<ProgressState>): ProgressState => ({ ...EMPTY_PROGRESS, ...o });
const g = (o: Partial<GameState> = {}): GameState => ({ ...emptyGame(), ...o });
const rich = (o: Partial<GameState> = {}) => g({ coinsEarned: 1000, ...o });
// 2026-12-02 is a Wednesday; 2026-11-28/29 are Saturday/Sunday.
const WED = "2026-12-02";

describe("weekday", () => {
  it("knows the calendar", () => {
    expect(weekday("2026-11-28")).toBe(6);
    expect(weekday("2026-11-29")).toBe(0);
    expect(weekday("2026-11-30")).toBe(1);
  });
});

describe("cover plan", () => {
  it("lists missed days after the streak's end", () => {
    expect(missedDays(p({ streak: 5, lastActiveDate: "2026-11-29" }), WED)).toEqual(["2026-11-30", "2026-12-01"]);
    expect(missedDays(p({ streak: 5, lastActiveDate: "2026-12-01" }), WED)).toEqual([]);
    expect(missedDays(p({ streak: 0, lastActiveDate: "2026-11-20" }), WED)).toEqual([]);
  });

  it("uses freezes only when they cover everything", () => {
    const prog = p({ streak: 5, lastActiveDate: "2026-11-29" });
    expect(coverPlan(prog, g({ freezesEarned: 2 }), WED)).toEqual({ weekend: [], freeze: ["2026-11-30", "2026-12-01"], uncovered: [] });
    expect(coverPlan(prog, g({ freezesEarned: 1 }), WED)).toEqual({ weekend: [], freeze: [], uncovered: ["2026-11-30", "2026-12-01"] });
  });

  it("lets the weekend pass cover Saturday and Sunday for free", () => {
    const prog = p({ streak: 5, lastActiveDate: "2026-11-27" }); // Friday; Mon 11-30 missed too
    const plan = coverPlan(prog, g({ freezesEarned: 1, weekendUntil: "2026-12-20" }), "2026-12-01");
    expect(plan).toEqual({ weekend: ["2026-11-28", "2026-11-29"], freeze: ["2026-11-30"], uncovered: [] });
    // An expired pass covers nothing.
    expect(coverPlan(prog, g({ freezesEarned: 1, weekendUntil: "2026-11-28" }), "2026-12-01").weekend).toEqual(["2026-11-28"]);
  });
});

describe("earn-back offer", () => {
  const lost = p({ streak: 12, lastActiveDate: "2026-11-30" }); // missed 12-01 only

  it("is offered within 48 hours for a real streak", () => {
    expect(earnBackOffer(lost, g(), WED)).toEqual({ days: ["2026-12-01"], streak: 12 });
    expect(earnBackOffer(p({ streak: 12, lastActiveDate: "2026-11-29" }), g(), WED)?.days).toHaveLength(2);
  });

  it("is not offered for short streaks, long gaps, saved streaks or twice a month", () => {
    expect(earnBackOffer(p({ streak: 2, lastActiveDate: "2026-11-30" }), g(), WED)).toBeNull();
    expect(earnBackOffer(p({ streak: 12, lastActiveDate: "2026-11-28" }), g(), WED)).toBeNull(); // 3 days missed
    expect(earnBackOffer(lost, g({ freezesEarned: 1 }), WED)).toBeNull(); // a freeze will cover it
    expect(earnBackOffer(lost, g({ earnBackDay: "2026-11-15" }), WED)).toBeNull();
    expect(earnBackOffer(lost, g({ earnBackDay: "2026-10-15" }), WED)).not.toBeNull();
  });
});

describe("fresh starts", () => {
  it("picks the most meaningful day", () => {
    expect(freshStart("2027-02-21")).toEqual({ kind: "ekushe" });
    expect(freshStart("2027-04-14")).toEqual({ kind: "boishakh" });
    expect(freshStart("2027-12-02", "2026-12-02")).toEqual({ kind: "anniversary", years: 1 });
    expect(freshStart("2027-01-01")).toEqual({ kind: "month" });
    expect(freshStart("2026-11-30")).toEqual({ kind: "monday" });
    expect(freshStart(WED)).toBeNull();
    expect(freshStart(WED, WED)).toBeNull(); // the first day isn't an anniversary
  });
});

describe("home line", () => {
  it("chooses earn-back, then welcome back, then a fresh start", () => {
    expect(comeback(p({ streak: 12, lastActiveDate: "2026-11-30" }), g(), WED)).toEqual({ kind: "earn-back", streak: 12, missed: 1 });
    expect(comeback(p({ streak: 12, lastActiveDate: "2026-11-25" }), g(), WED)).toEqual({ kind: "welcome-back", away: 7 });
    expect(comeback(p({ streak: 0, lastActiveDate: "2026-11-20" }), g(), "2026-11-30")).toEqual({ kind: "welcome-back", away: 10 });
    // Monday, active on Saturday with no streak worth earning back: the fresh-start line.
    expect(comeback(p({ streak: 1, lastActiveDate: "2026-11-28" }), g(), "2026-11-30")).toEqual({ kind: "fresh-start", day: { kind: "monday" } });
  });

  it("stays quiet for new learners, after practice today, and when the streak is at risk", () => {
    expect(comeback(EMPTY_PROGRESS, g(), "2026-11-30")).toBeNull();
    expect(comeback(p({ streak: 3, lastActiveDate: "2026-11-30" }), g(), "2026-11-30")).toBeNull();
    expect(comeback(p({ streak: 3, lastActiveDate: "2026-11-29" }), g(), "2026-11-30")).toBeNull();
  });
});

describe("weekend pass in the shop", () => {
  const now = new Date(2026, 11, 2, 12).getTime(); // local noon, 2 Dec

  it("lasts four weekends and stacks once", () => {
    const r = buy(rich(), "weekend-pass", now);
    expect(r.ok && r.state.weekendUntil).toBe("2026-12-29");
    const again = r.ok ? buy(r.state, "weekend-pass", now) : r;
    expect(again.ok && again.state.weekendUntil).toBe("2027-01-26");
    const third = again.ok ? buy(again.state, "weekend-pass", now) : again;
    expect(third).toEqual({ ok: false, reason: "full" });
    expect(r.ok && r.state.spent["weekend-pass"]).toBe(WEEKEND_PASS_PRICE);
  });

  it("survives storage and sync", () => {
    const s = sanitizeGame({ ...g({ weekendUntil: "2026-12-29", earnBackDay: "2026-11-01" }) });
    expect(s.weekendUntil).toBe("2026-12-29");
    expect(s.earnBackDay).toBe("2026-11-01");
    expect(sanitizeGame({ ...g(), weekendUntil: "soon" }).weekendUntil).toBeNull();
    const m = mergeGame(g({ weekendUntil: "2026-12-29" }), g({ weekendUntil: "2027-01-26", earnBackDay: "2026-11-01" }));
    expect([m.weekendUntil, m.earnBackDay]).toEqual(["2027-01-26", "2026-11-01"]);
  });

  it("explains what saved the streak", () => {
    expect(freezeNoticeText(1, 0)).toMatch(/^A streak freeze covered/);
    expect(freezeNoticeText(0, 2)).toMatch(/^Your weekend pass covered 2 weekend days\./);
    expect(freezeNoticeText(1, 2)).toMatch(/weekend pass.*and a streak freeze covered the rest/);
  });
});

describe("in the browser", () => {
  const seed = (o: Partial<ProgressState>) =>
    window.localStorage.setItem("banglalingo.progress.v1", JSON.stringify({ ...EMPTY_PROGRESS, ...o }));

  beforeEach(() => {
    window.localStorage.clear();
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 2, 18));
  });
  afterEach(() => vi.useRealTimers());

  it("earns a slipped streak back with today's first practice", () => {
    seed({ streak: 12, lastActiveDate: "2026-11-30", daily: { "2026-11-30": 20 } });
    expect(redeemEarnBack()).toBe(12);
    const after = progressStore.recordPractice(10);
    expect(after.streak).toBe(13);
    expect(after.frozen).toContain("2026-12-01");
    expect(readGame().earnBackDay).toBe(WED);
    expect(readGame().coinsEarned).toBe(EARN_BACK_COINS);
    expect(redeemEarnBack()).toBe(0); // once
  });

  it("without earn-back the streak restarts", () => {
    seed({ streak: 12, lastActiveDate: "2026-11-30", daily: { "2026-11-30": 20 } });
    expect(progressStore.recordPractice(10).streak).toBe(1);
  });

  it("covers a missed weekend on app open without spending freezes", () => {
    vi.setSystemTime(new Date(2026, 10, 30, 9)); // Monday
    seed({ streak: 6, lastActiveDate: "2026-11-27", daily: { "2026-11-27": 20 } });
    writeGame(g({ weekendUntil: "2026-12-20", freezesEarned: 1 }));
    expect(applyStreakFreezes()).toBe(2);
    expect(readGame().freezesUsed).toBe(0);
    expect(readGame().notice).toMatchObject({ days: 0, weekend: 2 });
    expect(progressStore.recordPractice(10).streak).toBe(7);
  });
});
