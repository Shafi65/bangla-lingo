// The practice plan, kept on this device (and synced when signed in; see lib/sync/adapters.ts).
// Every function is SSR-safe and swallows storage errors (private mode, quota, disabled).
import { PLAN_KEY, sanitizePlanRecord, type PlanRecord, type PracticePlan } from "./model";

export function parsePlanRecord(raw: string | null): PlanRecord | null {
  if (!raw) return null;
  try {
    return sanitizePlanRecord(JSON.parse(raw));
  } catch {
    return null;
  }
}

/** The raw stored string (a stable snapshot for useSyncExternalStore); null on the server or when unreadable. */
export function readPlanRaw(): string | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage.getItem(PLAN_KEY);
  } catch {
    return null;
  }
}

/** The stored record (including a "removed" one), or null when absent. */
export function readPlanRecord(): PlanRecord | null {
  return parsePlanRecord(readPlanRaw());
}

/** The current plan, or null when there is none. */
export function readPlan(): PracticePlan | null {
  return readPlanRecord()?.plan ?? null;
}

const listeners = new Set<() => void>();
const notify = () => listeners.forEach((l) => l());

/** For useSyncExternalStore: same-tab writes and cross-tab `storage` events. */
export function subscribePlan(listener: () => void): () => void {
  listeners.add(listener);
  const onStorage = (e: StorageEvent) => {
    if (e.key === PLAN_KEY || e.key === null) listener();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

/** Store a record as is (used by sync, which brings its own change time). Returns false when storage is unavailable. */
export function replacePlanRecord(record: PlanRecord): boolean {
  if (typeof window === "undefined") return false;
  try {
    window.localStorage.setItem(PLAN_KEY, JSON.stringify(record));
    notify();
    return true;
  } catch {
    return false;
  }
}

/** Save the learner's plan, stamped now. */
export function writePlan(plan: PracticePlan, now: number = Date.now()): boolean {
  return replacePlanRecord({ version: 1, updatedAt: now, plan });
}

/** Remove the plan. A "removed" record is kept so the removal wins over an older plan on another device. */
export function removePlan(now: number = Date.now()): boolean {
  return replacePlanRecord({ version: 1, updatedAt: now, plan: null });
}
