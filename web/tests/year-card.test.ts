import { describe, expect, it } from "vitest";
import { EMPTY_MEMORY, type WordMemoryState } from "@/lib/review/state";
import { EMPTY_PROGRESS, type ProgressState } from "@/lib/progress";
import { hasYear, yearCardYear, yearInReview } from "@/lib/profile/year";
import { YEAR_TITLE, yearTiles } from "@/lib/profile/yearCard";

const rec = (iso: string) => ({ completedAt: iso, bestAccuracy: 1, timesCompleted: 1 });
const words = [
  { id: "w1", lesson: "u01-l01", bn: "জল", tr: "jol", en: "water" },
  { id: "w2", lesson: "u01-l02", bn: "ভাত", tr: "bhat", en: "rice" },
  { id: "k", lesson: "s01-l01", bn: "ক", tr: "ko", en: "ko", letter: true },
];
const mem = (o: Record<string, { stability: number; reps: number }>): WordMemoryState => ({
  ...EMPTY_MEMORY,
  words: Object.fromEntries(
    Object.entries(o).map(([id, r]) => [id, { id, lapses: 0, difficulty: 5, due: 0, lastSeen: 0, run: 1, ...r }]),
  ),
});

describe("year card window", () => {
  it("runs from 1 December to 15 January", () => {
    expect(yearCardYear("2026-12-01")).toBe(2026);
    expect(yearCardYear("2027-01-15")).toBe(2026);
    expect(yearCardYear("2027-01-16")).toBeNull();
    expect(yearCardYear("2026-11-30")).toBeNull();
  });
});

describe("year in review", () => {
  const progress: ProgressState = {
    ...EMPTY_PROGRESS,
    xp: 640,
    streak: 9,
    lastActiveDate: "2026-12-01",
    completed: {
      "u01-l01": rec("2026-03-10T10:00:00"),
      "u01-l02": rec("2026-11-02T10:00:00"),
      "u00-old": rec("2025-12-30T10:00:00"),
      "u02-l01": { ...rec("2026-05-01T10:00:00"), placed: true } as never,
    },
  };

  it("counts this year's lessons and picks the best-remembered word", () => {
    const y = yearInReview({ year: 2026, progress, memory: mem({ w1: { stability: 20, reps: 5 }, w2: { stability: 3, reps: 4 }, k: { stability: 90, reps: 9 } }), words, today: "2026-12-02" });
    expect(y).toMatchObject({ year: 2026, lessons: 2, xp: 640, strongest: { bn: "জল", tr: "jol", en: "water" } });
    expect(y.bestStreak).toBeGreaterThanOrEqual(9);
    expect(y.words).toBe(3); // w1, w2 by memory and lesson; ক by memory
    expect(hasYear(y)).toBe(true);
  });

  it("needs a word reviewed at least twice to call it strongest", () => {
    expect(yearInReview({ year: 2026, progress, memory: mem({ w1: { stability: 20, reps: 1 } }), words, today: "2026-12-02" }).strongest).toBeNull();
  });

  it("has nothing to share for an empty year", () => {
    expect(hasYear(yearInReview({ year: 2026, progress: EMPTY_PROGRESS, memory: EMPTY_MEMORY, words, today: "2026-12-02" }))).toBe(false);
  });

  it("labels the tiles", () => {
    const y = { year: 2026, lessons: 1, words: 1200, bestStreak: 1, xp: 5, strongest: null };
    expect(yearTiles(y).map((t) => `${t.value} ${t.label}`)).toEqual(["1 lesson finished", "1,200 words learned", "1 best streak (day)", "5 XP earned"]);
  });

  it("titles the card with lexicon words", () => {
    expect(YEAR_TITLE).toEqual({ bn: "আমার বাংলা বছর", tr: "amar bangla bochhor", en: "my Bengali year" });
  });
});
