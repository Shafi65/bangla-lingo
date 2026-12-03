// Browser storage for the game layer (coins, freezes, quests) plus the actions the UI calls.
// Signed-in learners sync it through the user_features document (lib/sync/adapters.ts).
import { useSyncExternalStore } from "react";
import { localDateKey, progressStore, type ProgressState } from "../progress";
import { coverPlan, EARN_BACK_COINS, earnBackOffer } from "./comeback";
import {
  applyEvent,
  buy,
  claimChest,
  clearNotice,
  emptyGame,
  ensureToday,
  equipLamp,
  setStreakGoal,
  sanitizeGame,
  spendFreezes,
  type EventResult,
  type GameEvent,
  type GameState,
  type ShopResult,
} from "./engine";

export const GAME_KEY = "banglalingo.game.v1";

const EMPTY = Object.freeze(emptyGame()) as GameState;
const listeners = new Set<() => void>();
let cacheRaw: string | null | undefined;
let cacheState: GameState = EMPTY;
let memoryOnly: GameState | null = null;

export function readGame(): GameState {
  if (typeof window === "undefined") return EMPTY;
  if (memoryOnly) return memoryOnly;
  let raw: string | null = null;
  try {
    raw = window.localStorage.getItem(GAME_KEY);
  } catch {
    return cacheState;
  }
  if (raw === cacheRaw) return cacheState; // stable snapshot
  cacheRaw = raw;
  try {
    cacheState = raw ? sanitizeGame(JSON.parse(raw)) : EMPTY;
  } catch {
    cacheState = EMPTY;
  }
  return cacheState;
}

export function writeGame(next: GameState): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(GAME_KEY, JSON.stringify(next));
  } catch {
    memoryOnly = next; // storage full or blocked: keep it for this visit
  }
  listeners.forEach((l) => l());
}

export function subscribeGame(listener: () => void): () => void {
  listeners.add(listener);
  const onStorage = (e: StorageEvent) => {
    if (e.key === GAME_KEY || e.key === null) listener();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

/** Reactive game state; an empty state during SSR and the first hydration. */
export function useGame(): GameState {
  return useSyncExternalStore(subscribeGame, readGame, () => EMPTY);
}

const canPractice = (p: ProgressState) => Object.values(p.completed).some((r) => !r.placed);

/** Make sure today's quests exist (called when a page that shows them mounts). */
export function refreshQuests(today = localDateKey()): GameState {
  const g = readGame();
  const next = ensureToday(g, today, { canPractice: canPractice(progressStore.get()) });
  if (next !== g) writeGame(next);
  return next;
}

/** Record something the learner did. Never throws: the game layer is never essential. */
export function recordGameEvent(e: GameEvent, today = localDateKey()): EventResult | null {
  try {
    const r = applyEvent(readGame(), e, today, { canPractice: canPractice(progressStore.get()) });
    writeGame(r.state);
    return r;
  } catch {
    return null;
  }
}

export function openChest(): number {
  const r = claimChest(readGame());
  if (r.coins) writeGame(r.state);
  return r.coins;
}

/** Buy a shop item (see SHOP in engine.ts). */
export function purchase(id: string): ShopResult {
  const r = buy(readGame(), id, Date.now());
  if (r.ok) writeGame(r.state);
  return r;
}

export function lightLamp(id: string | null): void {
  writeGame(equipLamp(readGame(), id));
}

export function commitToStreak(target: number, today = localDateKey()): void {
  writeGame(setStreakGoal(readGame(), target, today));
}

/**
 * If the learner missed days and the weekend pass plus held freezes cover them all, use them so the
 * streak survives. Called when the app opens. Returns how many days were covered.
 */
export function applyStreakFreezes(today = localDateKey()): number {
  try {
    const g = readGame();
    const plan = coverPlan(progressStore.get(), g, today);
    if (plan.uncovered.length) return 0;
    const days = [...plan.weekend, ...plan.freeze];
    if (!days.length) return 0;
    progressStore.freezeDays(days);
    writeGame(spendFreezes(g, plan.freeze.length, today, plan.weekend.length));
    return days.length;
  } catch {
    return 0;
  }
}

/**
 * Earn back a streak that slipped (see earnBackOffer): call just before today's first lesson or
 * practice is recorded, so the missed days are bridged before the streak would restart at 1.
 * Returns the streak that was restored, or 0.
 */
export function redeemEarnBack(today = localDateKey()): number {
  try {
    const g = readGame();
    const offer = earnBackOffer(progressStore.get(), g, today);
    if (!offer) return 0;
    progressStore.freezeDays(offer.days);
    writeGame({ ...g, earnBackDay: today, coinsEarned: g.coinsEarned + EARN_BACK_COINS });
    return offer.streak;
  } catch {
    return 0;
  }
}

export function dismissNotice(): void {
  const g = readGame();
  const next = clearNotice(g);
  if (next !== g) writeGame(next);
}

/** Replace the whole state (account sync). */
export function replaceGame(next: GameState): void {
  writeGame(sanitizeGame(next));
}
