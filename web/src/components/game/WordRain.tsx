"use client";

import Link from "next/link";
import { AnimatePresence, motion } from "motion/react";
import { useCallback, useEffect, useRef, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { CoinIcon } from "@/components/icons";
import { CountUp } from "@/components/motion/CountUp";
import { useReviewData } from "@/components/review/useReviewData";
import { celebrate } from "@/lib/celebrate";
import { ARCADE_DAILY_COINS } from "@/lib/game/engine";
import {
  fallSeconds,
  levelFor,
  PER_LEVEL,
  pickDrop,
  RAIN_LIVES,
  RAIN_MIN_WORDS,
  rainPool,
  spawnSeconds,
  typedMatches,
  typedPrefix,
  wordPoints,
} from "@/lib/game/rain";
import { recordGameEvent, useGame } from "@/lib/game/storage";
import { coreMeaning } from "@/lib/review/session";
import type { WordIndex } from "@/lib/review/targets";
import type { ReviewWord } from "@/lib/review/types";
import { playSfx, preloadSfx } from "@/lib/sfx";

interface Drop {
  key: number;
  word: ReviewWord;
  /** Across the field, 0..1; the drop is anchored at the same fraction of its own width, so it never pokes out. */
  x: number;
  /** Top, 0..1 of the field height (1 = landed). */
  y: number;
  /** Field heights per second. */
  speed: number;
}

interface Run {
  pool: ReviewWord[];
  cursor: number;
  drops: Drop[];
  nextKey: number;
  untilSpawn: number;
  cleared: number;
  score: number;
  lives: number;
}

/** What the screen shows: a copy of the run, taken each frame (render never reads the loop's ref). */
type View = Pick<Run, "score" | "lives" | "cleared"> & { drops: Drop[] };
const snapshot = (r: Run): View => ({ score: r.score, lives: r.lives, cleared: r.cleared, drops: r.drops.map((d) => ({ ...d })) });

const fresh = (pool: ReviewWord[]): Run => ({ pool, cursor: 0, drops: [], nextKey: 1, untilSpawn: 0.3, cleared: 0, score: 0, lives: RAIN_LIVES });

/** Random left edge, kept clear of the newest drops (only ever called from the game loop). */
function laneFor(drops: readonly Drop[]): number {
  const recent = drops.slice(-3).map((d) => d.x);
  for (let tries = 0; tries < 8; tries++) {
    const x = 0.04 + Math.random() * 0.92;
    if (recent.every((r) => Math.abs(r - x) > 0.18)) return x;
  }
  return 0.04 + Math.random() * 0.92;
}

/**
 * Word rain: Bengali words fall; type how each sounds before it lands. A reading drill built on the
 * words you have learned (and letters, while you know only a few words).
 */
export function WordRain({ words, index }: { words: ReviewWord[]; index: WordIndex }) {
  const { memory, now: mounted, learned } = useReviewData(words, index);
  const game = useGame();
  const [phase, setPhase] = useState<"intro" | "play" | "over">("intro");
  const run = useRef<Run>(fresh([]));
  const [view, setView] = useState<View>(() => snapshot(fresh([])));
  const [typed, setTyped] = useState("");
  const [missed, setMissed] = useState<ReviewWord | null>(null);
  const [said, setSaid] = useState<{ n: number; text: string } | null>(null);
  const [result, setResult] = useState<{ coins: number; best: boolean; capped: boolean; score: number } | null>(null);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => preloadSfx(), []);

  const pool = mounted ? rainPool(words, learned, memory.words, mounted) : [];

  const start = () => {
    run.current = fresh(rainPool(words, learned, memory.words, Date.now()));
    setView(snapshot(run.current));
    setTyped("");
    setMissed(null);
    setSaid(null);
    setResult(null);
    setPhase("play");
    window.setTimeout(() => input.current?.focus(), 50);
  };

  const finish = useCallback(() => {
    setPhase("over");
    const score = run.current.score;
    const r = recordGameEvent({ type: "rain", score });
    setResult({ coins: r?.coins ?? 0, best: !!r?.newBest && score > 0, capped: !!r?.capped, score });
    playSfx(r?.newBest && score > 0 ? "streak" : "complete");
    if (r?.newBest && score > 0) celebrate("big");
  }, []);

  // The game loop: move drops, land them, spawn new ones. Pauses while the tab is hidden.
  useEffect(() => {
    if (phase !== "play") return;
    let raf = 0;
    let last = performance.now();
    const step = (t: number) => {
      const dt = Math.min(0.1, (t - last) / 1000); // a long pause (hidden tab) doesn't teleport drops
      last = t;
      const r = run.current;
      const level = levelFor(r.cleared);
      for (const d of r.drops) d.y += d.speed * dt;
      const landed = r.drops.filter((d) => d.y >= 1);
      if (landed.length) {
        r.drops = r.drops.filter((d) => d.y < 1);
        r.lives = Math.max(0, r.lives - landed.length);
        setMissed(landed[0].word);
        playSfx("wrong");
      }
      r.untilSpawn -= dt;
      if (r.untilSpawn <= 0 && r.pool.length) {
        const i = pickDrop(r.pool, r.cursor, level, r.drops.map((d) => d.word));
        if (i >= 0) {
          // Each drop falls at its own pace around the level's speed, like the original's spread.
          const secs = fallSeconds(level) * (0.85 + Math.random() * 0.3);
          r.drops.push({ key: r.nextKey++, word: r.pool[i], x: laneFor(r.drops), y: -0.08, speed: 1 / secs });
          r.cursor = i + 1;
        }
        r.untilSpawn = spawnSeconds(level);
      }
      setView(snapshot(r));
      if (r.lives <= 0) {
        finish();
        return;
      }
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [phase, finish]);

  const onType = (value: string) => {
    const r = run.current;
    const hit = r.drops.find((d) => typedMatches(value, d.word));
    if (!hit) {
      setTyped(value);
      return;
    }
    const level = levelFor(r.cleared);
    r.drops = r.drops.filter((d) => d !== hit);
    r.score += wordPoints(hit.word, level);
    r.cleared += 1;
    const up = levelFor(r.cleared) > level;
    playSfx(up ? "combo" : "correct");
    setSaid((x) => ({ n: (x?.n ?? 0) + 1, text: `${hit.word.tr}: ${coreMeaning(hit.word.en)}${up ? `. Level ${levelFor(r.cleared)}` : ""}` }));
    setTyped("");
    setView(snapshot(r));
  };

  const r = view;
  const level = levelFor(r.cleared);

  return (
    <AppShell>
      <AnimatePresence mode="wait">
        {phase === "intro" && (
          <motion.div key="intro" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }} className="flex flex-col gap-4">
            <h1 className="text-3xl font-black">Word rain</h1>
            <p className="font-semibold text-muted">
              The monsoon is here. Bengali words fall like rain: type how each one sounds (in English letters, like <span className="font-black text-ink">ami</span>) before
              it lands. Three misses and the round is over. Words get longer and faster every {PER_LEVEL} you clear.
            </p>
            {game.stats.rainBest > 0 && <p className="font-black text-sun-dark">Your best: {game.stats.rainBest}</p>}
            {mounted && pool.length < RAIN_MIN_WORDS ? (
              <p className="rounded-2xl bg-sunk px-4 py-3 font-bold text-ink">
                Learn a few more words or letters first: you need {RAIN_MIN_WORDS}, you have {pool.length}.{" "}
                <Link href="/" className="text-brand-dark underline">
                  Go to the course
                </Link>
              </p>
            ) : (
              <motion.button type="button" onClick={start} disabled={!mounted} className="btn btn-primary w-full sm:w-60" whileTap={{ scale: 0.96 }}>
                Start the rain
              </motion.button>
            )}
            <Link href="/practice" className="font-extrabold text-brand-dark underline">
              Back to Practice
            </Link>
          </motion.div>
        )}

        {phase === "play" && (
          <motion.div key="play" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="flex flex-col gap-3">
            <div className="flex items-center justify-between gap-3 font-black">
              <span className="text-2xl tabular-nums text-ink" data-testid="rain-score">
                {r.score}
              </span>
              <span className="chip bg-brand-light text-brand-dark">Level {level}</span>
              <span className="text-lg" role="img" aria-label={`${r.lives} of ${RAIN_LIVES} umbrellas left`}>
                {Array.from({ length: RAIN_LIVES }, (_, i) => (
                  <span key={i} aria-hidden className={i < r.lives ? "" : "opacity-25 grayscale"}>
                    ☂
                  </span>
                ))}
              </span>
            </div>

            <label className="flex flex-col gap-1">
              <span className="text-sm font-extrabold text-muted">Type the sound of a falling word</span>
              <input
                ref={input}
                value={typed}
                onChange={(e) => onType(e.target.value)}
                autoComplete="off"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                inputMode="text"
                className="min-h-12 rounded-2xl border-2 border-line-strong bg-surface px-4 text-lg font-bold text-ink focus:border-brand focus:outline-none"
                aria-describedby="rain-help"
              />
            </label>
            <p id="rain-help" className="sr-only">
              Words are shown in Bengali script. Matches are announced.
            </p>
            <p className="sr-only" aria-live="polite">
              {said && <span key={said.n}>{said.text}</span>}
            </p>

            <div
              className="relative h-[52vh] max-h-[480px] min-h-[300px] overflow-hidden rounded-[var(--radius-card)]"
              style={{ background: "linear-gradient(180deg, #3d5a80 0%, #6d8fb5 55%, #a9c2d9 100%)" }}
              aria-hidden
            >
              {r.drops.map((d) => {
                const hot = typedPrefix(typed, d.word);
                return (
                  <div
                    key={d.key}
                    data-tr={d.word.tr}
                    className={`absolute flex items-center justify-center rounded-[50%_50%_50%_50%/60%_60%_40%_40%] px-3 py-2 shadow-md transition-colors ${
                      hot ? "bg-sun text-white ring-4 ring-sun/40" : "bg-white/90 text-ink"
                    }`}
                    style={{ left: `${d.x * 100}%`, top: `${d.y * 100}%`, transform: `translate(-${d.x * 100}%, -100%)` }}
                  >
                    <span lang="bn" className="text-xl font-bold whitespace-nowrap">
                      {d.word.bn}
                    </span>
                  </div>
                );
              })}
              {/* The ground the drops must not reach: a strip of paddy field. */}
              <div className="absolute inset-x-0 bottom-0 h-3 bg-[#5c8d3a]" />
            </div>

            <AnimatePresence>
              {missed && (
                <motion.p
                  key={missed.id}
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0 }}
                  className="rounded-2xl bg-accent-light px-4 py-2 font-bold text-accent-dark"
                >
                  Missed: <span lang="bn">{missed.bn}</span> is <span className="font-black">{missed.tr}</span> ({coreMeaning(missed.en)})
                </motion.p>
              )}
            </AnimatePresence>
          </motion.div>
        )}

        {phase === "over" && result && (
          <motion.div key="over" initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }} className="flex flex-col items-center gap-4 pt-6 text-center">
            <h1 className="text-3xl font-black text-brand-dark">{result.best ? "New best!" : "The rain stopped"}</h1>
            <p className="text-6xl font-black tabular-nums text-ink">
              <CountUp to={result.score} delay={0.2} />
            </p>
            <p className="font-bold text-muted">
              Level {level} · {r.cleared} words · best {game.stats.rainBest}
            </p>
            {result.coins > 0 && (
              <p className="flex items-center gap-2 rounded-2xl bg-sun-light px-5 py-3 text-xl font-black text-sun-dark">
                <CoinIcon />
                <span>+{result.coins} taka coins</span>
              </p>
            )}
            {result.capped && (
              <p className="text-sm font-bold text-muted">Today&apos;s arcade coins are used up ({ARCADE_DAILY_COINS}). Play for fun, or come back tomorrow.</p>
            )}
            {missed && (
              <p className="font-semibold text-ink">
                Last miss: <span lang="bn">{missed.bn}</span> = {missed.tr}
              </p>
            )}
            <div className="flex w-full max-w-sm flex-col gap-3">
              <button type="button" autoFocus onClick={start} className="btn btn-primary w-full">
                Play again
              </button>
              <Link href="/practice" className="btn btn-ghost w-full">
                Back to Practice
              </Link>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </AppShell>
  );
}
