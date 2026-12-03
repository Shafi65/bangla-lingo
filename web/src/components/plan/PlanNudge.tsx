"use client";

import { useState, useSyncExternalStore } from "react";
import { localDateKey, useProgress } from "@/lib/progress";
import { PRESETS, dismissDay, isNudgeTime, nudgeText, readDismissedDay, usePlan } from "@/lib/plan";

// A once-a-minute clock for the home line. The server snapshot is null, so nothing reads the clock
// while the page is prerendered, and the first client render matches the server's.
const listeners = new Set<() => void>();
let timer: number | undefined;
function subscribeMinute(cb: () => void) {
  listeners.add(cb);
  if (timer === undefined) timer = window.setInterval(() => listeners.forEach((l) => l()), 30_000);
  return () => {
    listeners.delete(cb);
    if (listeners.size === 0 && timer !== undefined) {
      window.clearInterval(timer);
      timer = undefined;
    }
  };
}
const minuteNow = () => Math.floor(Date.now() / 60_000);

/** On a practice day near the planned time: "Your plan: after tea, one lesson". Dismissible; no notifications. */
export function PlanNudge() {
  const plan = usePlan();
  const progress = useProgress();
  const minute = useSyncExternalStore(subscribeMinute, minuteNow, () => null);
  const [, bump] = useState(0);

  if (!plan || minute === null) return null;
  const now = new Date(minute * 60_000);
  const day = localDateKey(now);
  if (!isNudgeTime(plan, now)) return null;
  if ((progress.daily[day] ?? 0) > 0) return null; // already practised today
  if (readDismissedDay() === day) return null;

  return (
    <div className="mb-4 flex items-center gap-3 rounded-2xl border-2 border-brand/30 bg-brand-light py-2 pr-2 pl-4 font-bold text-brand-dark">
      <p role="status" data-testid="plan-nudge" className="min-w-0 flex-1">
        {nudgeText(plan)}
        {PRESETS[plan.preset].emoji && <span aria-hidden> {PRESETS[plan.preset].emoji}</span>}
      </p>
      <button
        type="button"
        aria-label="Dismiss plan reminder"
        onClick={() => {
          dismissDay(day);
          bump((n) => n + 1);
        }}
        className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl hover:bg-brand/10"
      >
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden>
          <path d="M6 6l12 12M18 6L6 18" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" />
        </svg>
      </button>
    </div>
  );
}
