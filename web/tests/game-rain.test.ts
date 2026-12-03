import { describe, expect, it } from "vitest";
import { applyEvent, ARCADE_DAILY_COINS, emptyGame, sanitizeGame } from "@/lib/game/engine";
import { fallSeconds, levelFor, maxLength, pickDrop, rainPool, romanLetters, spawnSeconds, typedMatches, typedPrefix, wordPoints } from "@/lib/game/rain";
import type { ReviewWord } from "@/lib/review/types";

const w = (id: string, bn: string, tr: string, letter = false): ReviewWord => ({ id, bn, tr, en: id, lesson: "u01-l01", lessonTitle: "", unit: "u01", unitTitle: "", letter });
const DAY = "2026-12-02";
const opts = { canPractice: true };

describe("word rain rules", () => {
  it("speeds up and shortens the gap with each level, within limits", () => {
    expect(fallSeconds(1)).toBe(9);
    expect(fallSeconds(5)).toBeLessThan(fallSeconds(4));
    expect(fallSeconds(99)).toBe(3.5);
    expect(spawnSeconds(1)).toBe(2.4);
    expect(spawnSeconds(99)).toBe(1);
    expect([0, 5, 6, 12].map(levelFor)).toEqual([1, 1, 2, 3]);
    expect([1, 3, 5, 7].map(maxLength)).toEqual([4, 6, 8, Infinity]);
  });

  it("matches the typed sound, ignoring case, spaces and the nasal mark", () => {
    const hya = w("hya", "হ্যাঁ", "hya~");
    expect(typedMatches("hya", hya)).toBe(true);
    expect(typedMatches("HYA", hya)).toBe(true);
    expect(typedMatches("hy", hya)).toBe(false);
    expect(typedPrefix("hy", hya)).toBe(true);
    expect(typedPrefix("x", hya)).toBe(false);
    expect(typedPrefix("", hya)).toBe(false);
    expect(typedMatches("", w("x", "~", "~"))).toBe(false);
    expect(romanLetters("hya~")).toBe(3);
    expect(wordPoints(hya, 3)).toBe(9);
  });

  it("rains learned single words, and letters too while few words are known", () => {
    const words = [w("ami", "আমি", "ami"), w("phrase", "কেমন আছেন", "kemon achhen"), w("l-ko", "ক", "ko", true), w("new", "নতুন", "notun")];
    const pool = rainPool(words, new Set(["ami", "phrase", "l-ko"]), {}, 0);
    expect(pool.map((x) => x.id).sort()).toEqual(["ami", "l-ko"]);
  });

  it("drops short words first and never two with the same sound at once", () => {
    const pool = [w("long", "বাংলাদেশ", "bangladesh"), w("a", "আমি", "ami"), w("b", "আমি", "ami")];
    expect(pickDrop(pool, 0, 1, [])).toBe(1); // too long for level 1, skipped
    expect(pickDrop(pool, 2, 1, [pool[1]])).toBe(0); // same sound falling; falls back to any free word
    expect(pickDrop([pool[1]], 0, 1, [pool[1]])).toBe(-1);
    const ma = w("ma", "মা", "ma"), mama = w("mama", "মামা", "mama"), baba = w("baba", "বাবা", "baba");
    expect(pickDrop([mama, baba], 0, 1, [ma])).toBe(1); // "ma" falling: "mama" would be untypeable
    expect(pickDrop([ma, baba], 0, 1, [mama])).toBe(1);
  });
});

describe("word rain in the game layer", () => {
  it("records rounds and best, and shares the daily arcade cap with the speed round", () => {
    let g = emptyGame();
    const a = applyEvent(g, { type: "rain", score: 200 }, DAY, opts);
    expect(a.coins).toBe(10);
    expect(a.newBest).toBe(true);
    expect(a.state.stats.rainBest).toBe(200);
    g = a.state;
    let paid = a.coins;
    for (let i = 0; i < 3; i++) {
      const r = applyEvent(g, { type: "speed", score: 400 }, DAY, opts);
      paid += r.coins;
      g = r.state;
    }
    expect(paid).toBe(ARCADE_DAILY_COINS);
    expect(g.stats.rainRounds).toBe(1);
  });

  it("reads the round-2 name for today's arcade coins", () => {
    const g = sanitizeGame({ v: 1, today: { day: DAY, quests: [{ id: "xp-20", progress: 0 }], claimed: false, speedCoins: 12 } });
    expect(g.today?.arcadeCoins).toBe(12);
  });
});
