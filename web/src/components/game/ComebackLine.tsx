"use client";

import Link from "next/link";
import { useState } from "react";
import { comeback, type Comeback, type FreshStart } from "@/lib/game/comeback";
import { useGame } from "@/lib/game/storage";
import { useOnboarding } from "@/lib/onboarding/useOnboarding";
import { localDateKey, useProgress } from "@/lib/progress";
import { FlameIcon } from "../icons";

// "Dismissed today" for the line, on this device only: the day key plus which line it was, so a
// dismissed Monday line doesn't hide a welcome back later the same day.
const DISMISS_KEY = "banglalingo.comeback.dismissed.v1";
const tag = (day: string, c: Comeback) => `${day}:${c.kind}`;

function readDismissed(): string | null {
  try {
    return window.localStorage.getItem(DISMISS_KEY);
  } catch {
    return null;
  }
}

/**
 * Today's line for a returning learner, or null. Null during prerender and hydration (progress is
 * empty then), so nothing reads the clock on the server.
 */
export function useComeback(): { line: Comeback | null; dismiss: () => void } {
  const progress = useProgress();
  const game = useGame();
  const started = useOnboarding()?.completedAt;
  const [, bump] = useState(0);
  if (!progress.lastActiveDate) return { line: null, dismiss: () => {} };
  const today = localDateKey();
  const startDay = started ? localDateKey(new Date(started)) : null;
  const line = comeback(progress, game, today, startDay);
  if (!line || readDismissed() === tag(today, line)) return { line: null, dismiss: () => {} };
  return {
    line,
    dismiss: () => {
      try {
        window.localStorage.setItem(DISMISS_KEY, tag(today, line));
      } catch {
        // storage blocked: the line comes back on reload, which is fine
      }
      bump((n) => n + 1);
    },
  };
}

export function freshStartText(d: FreshStart): string {
  switch (d.kind) {
    case "ekushe":
      return "Today is Ekushe, 21 February: Language Martyrs' Day in Bangladesh and International Mother Language Day. A fitting day to learn a few more words.";
    case "boishakh":
      return "Happy Pohela Boishakh, the Bengali New Year! Start the year with a lesson.";
    case "anniversary":
      return `You started learning Bengali ${d.years === 1 ? "a year" : `${d.years} years`} ago today. Look how far you've come.`;
    case "month":
      return "A new month starts today. Where do you want your Bengali to be by the end of it?";
    case "monday":
      return "New week, fresh start. One lesson today sets the tone.";
  }
}

/** The home-page line: earn back a slipped streak, welcome back, or a fresh-start day. */
export function ComebackLine({ line, onDismiss, canPractice }: { line: Comeback; onDismiss: () => void; canPractice: boolean }) {
  const review = canPractice && line.kind !== "fresh-start";
  return (
    <div
      className={`mb-4 flex flex-col gap-3 rounded-2xl border-2 px-4 py-3 font-bold ${
        line.kind === "earn-back" ? "border-sun/50 bg-sun-light text-sun-dark" : "border-brand/30 bg-brand-light text-brand-dark"
      }`}
      data-testid="comeback-line"
      data-kind={line.kind}
    >
      <div className="flex items-start gap-3">
        {line.kind === "earn-back" && (
          <span className="mt-0.5 shrink-0 text-sun">
            <FlameIcon size={26} />
          </span>
        )}
        <p role="status" className="min-w-0 flex-1 text-pretty">
          {line.kind === "earn-back" ? (
            <>
              <span className="font-black">Welcome back!</span> Your {line.streak}-day streak slipped while you were away.
              Finish one lesson or a quick review today and it&apos;s yours again.
            </>
          ) : line.kind === "welcome-back" ? (
            <>
              <span className="font-black">Welcome back!</span> It&apos;s been {line.away} days. The words you learned are
              still there, and a quick review brings them back fast.
            </>
          ) : (
            freshStartText(line.day)
          )}
        </p>
      </div>
      <div className="flex justify-end gap-2">
        <button type="button" onClick={onDismiss} className="min-h-11 rounded-xl px-3 font-extrabold hover:bg-surface/60">
          {review ? "Not now" : "Got it"}
        </button>
        {review && (
          <Link href="/practice" className="btn btn-primary min-h-11 px-4">
            Quick review
          </Link>
        )}
      </div>
    </div>
  );
}
