"use client";
// Installing the web app to the home screen, and the app-icon badge.
//
// Chromium browsers fire `beforeinstallprompt` once per page load when the app can be installed; it
// usually arrives before the home page mounts, so `startInstallListener()` is called from the root
// layout (OfflineStatus) and the event is kept here until the install card asks for it. Safari on
// iPhone/iPad has no install event: the card shows the Share -> "Add to Home Screen" steps instead.
import { useSyncExternalStore } from "react";

/** The non-standard Chromium event (not in lib.dom). */
export interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

let deferred: BeforeInstallPromptEvent | null = null;
let installedNow = false;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
let started = false;

type EarlyWindow = Window & { __blInstallEvent?: BeforeInstallPromptEvent | null; __blInstalled?: boolean };

/**
 * Start listening for the install event (idempotent). Picks up an event the inline head script
 * (install-early.ts) caught before the app hydrated.
 */
export function startInstallListener(): void {
  if (started || typeof window === "undefined") return;
  started = true;
  const early = window as EarlyWindow;
  if (early.__blInstallEvent) deferred = early.__blInstallEvent;
  if (early.__blInstalled) installedNow = true;
  early.__blInstallEvent = null;
  if (deferred || installedNow) emit();
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault(); // keep Chrome's mini-infobar away; we offer our own card
    deferred = e as BeforeInstallPromptEvent;
    emit();
  });
  window.addEventListener("appinstalled", () => {
    deferred = null;
    installedNow = true;
    emit();
  });
}

function subscribe(cb: () => void) {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

/** True while a Chromium install prompt is available. */
export function useCanPromptInstall(): boolean {
  return useSyncExternalStore(subscribe, () => deferred !== null, () => false);
}

/** True once the app was installed during this visit (the card can say thanks and go away). */
export function useJustInstalled(): boolean {
  return useSyncExternalStore(subscribe, () => installedNow, () => false);
}

/** Show the browser's install dialog. Resolves to whether the learner accepted. */
export async function promptInstall(): Promise<boolean> {
  const e = deferred;
  if (!e) return false;
  deferred = null; // each event can prompt only once
  emit();
  try {
    await e.prompt();
    return (await e.userChoice).outcome === "accepted";
  } catch {
    return false;
  }
}

/** iPhone, iPod or iPad (iPadOS reports itself as a Mac with touch). */
export function isIOS(ua: string, maxTouchPoints: number): boolean {
  return /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && maxTouchPoints > 1);
}

/**
 * In-app browsers (Facebook, Instagram, Messenger, Line, Snapchat, Android WebViews) cannot install
 * web apps, so the card stays hidden there. WhatsApp opens links in the system browser.
 */
export function isInAppBrowser(ua: string): boolean {
  return /FBAN|FBAV|FB_IAB|Instagram|Messenger|Line\/|Snapchat|; wv\)/.test(ua);
}

const SNOOZE_KEY = "banglalingo.install.snoozedUntil";
/** "Not now" hides the card for two weeks. */
export const SNOOZE_MS = 14 * 24 * 60 * 60 * 1000;

export function readSnoozedUntil(): number {
  try {
    return Number(localStorage.getItem(SNOOZE_KEY)) || 0;
  } catch {
    return 0;
  }
}

export function snoozeInstall(now: number = Date.now()): void {
  try {
    localStorage.setItem(SNOOZE_KEY, String(now + SNOOZE_MS));
  } catch {
    // Storage blocked: the card simply comes back next visit.
  }
}

type BadgeNavigator = Navigator & {
  setAppBadge?: (n?: number) => Promise<void>;
  clearAppBadge?: () => Promise<void>;
};

/**
 * Show the number of reviews due on the installed app's icon (Badging API: installed apps on
 * desktop Chrome/Edge, and on iPhone/iPad once notifications are allowed). No-op elsewhere.
 */
export function setReviewBadge(due: number): void {
  const nav = typeof navigator === "undefined" ? undefined : (navigator as BadgeNavigator);
  if (!nav?.setAppBadge || !nav.clearAppBadge) return;
  const done = due > 0 ? nav.setAppBadge(Math.min(due, 99)) : nav.clearAppBadge();
  done.catch(() => {});
}
