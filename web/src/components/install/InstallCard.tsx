"use client";

import { useState, useSyncExternalStore } from "react";
import { useInstalled } from "@/lib/offline/hooks";
import { useNow } from "@/lib/review";
import { isInAppBrowser, isIOS, promptInstall, readSnoozedUntil, snoozeInstall, useCanPromptInstall, useJustInstalled } from "@/lib/install";

const noop = () => () => {};

/** Platform facts read once on the client; the server and first render see "unknown". */
function usePlatform(): "ios" | "in-app" | "other" | "unknown" {
  return useSyncExternalStore(
    noop,
    () => {
      const ua = navigator.userAgent;
      if (isInAppBrowser(ua)) return "in-app";
      return isIOS(ua, navigator.maxTouchPoints) ? "ios" : "other";
    },
    () => "unknown",
  );
}

/**
 * Floating "install the app" card for the home page (rendered in OfflineStatus's bottom stack, so it
 * stays in view while the course map scrolls to the current lesson). Shown once the learner has
 * finished a lesson and the app can actually be installed: Chromium's install dialog, or the Add to
 * Home Screen steps on iPhone/iPad. Hidden in the installed app, in in-app browsers, and for two
 * weeks after "Not now".
 */
export function InstallCard({ eligible }: { eligible: boolean }) {
  const installed = useInstalled();
  const canPrompt = useCanPromptInstall();
  const justInstalled = useJustInstalled();
  const platform = usePlatform();
  const snoozedUntil = useSyncExternalStore(noop, readSnoozedUntil, () => Number.MAX_SAFE_INTEGER);
  const now = useNow(); // 0 on the server and first render, then the current minute
  const [hidden, setHidden] = useState(false);

  if (!eligible || installed || hidden || platform === "unknown" || platform === "in-app") return null;
  if (justInstalled) {
    return (
      <p role="status" className="animate-enter pointer-events-auto rounded-full border-2 border-line bg-brand-light px-4 py-2 text-sm font-extrabold text-brand-dark shadow-[var(--shadow-lift)]">
        Installed. Open BanglaLingo from your home screen any time.
      </p>
    );
  }
  if (!now || snoozedUntil > now) return null;
  const ios = platform === "ios";
  if (!ios && !canPrompt) return null;

  const notNow = () => {
    snoozeInstall();
    setHidden(true);
  };

  return (
    <section
      aria-labelledby="install-title"
      className="animate-enter pointer-events-auto w-full max-w-md rounded-2xl border-2 border-line-strong bg-surface px-4 py-3 shadow-[var(--shadow-lift)]"
    >
      <h2 id="install-title" className="font-black">
        Add BanglaLingo to your home screen
      </h2>
      <p className="text-sm font-semibold text-pretty text-muted">One tap to open, and it works offline.</p>
      {ios && (
        <p className="mt-1 text-sm font-bold text-pretty">
          Tap <span className="font-black">Share</span> <ShareGlyph />, then{" "}
          <span className="font-black">Add to Home Screen</span>.
        </p>
      )}
      <div className="mt-2 flex flex-wrap gap-2">
        {!ios && (
          <button type="button" className="btn btn-primary btn-sm !px-4" onClick={() => void promptInstall()}>
            Install the app
          </button>
        )}
        <button type="button" className="btn btn-ghost btn-sm !px-4" onClick={notNow}>
          Not now
        </button>
      </div>
    </section>
  );
}

/** The iOS share icon (a box with an arrow), drawn small so the step can point at it. */
function ShareGlyph() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className="inline size-4 align-text-bottom" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 3v12M8 7l4-4 4 4" />
      <path d="M6 11H5a1 1 0 0 0-1 1v8a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-8a1 1 0 0 0-1-1h-1" />
    </svg>
  );
}
