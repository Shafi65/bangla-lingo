// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  isInAppBrowser,
  isIOS,
  promptInstall,
  readSnoozedUntil,
  setReviewBadge,
  snoozeInstall,
  SNOOZE_MS,
  startInstallListener,
} from "@/lib/install";

const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1";
const IPAD_DESKTOP_MODE = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15";
const ANDROID_CHROME = "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36";
const ANDROID_WEBVIEW = "Mozilla/5.0 (Linux; Android 14; Pixel 8; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/131.0.0.0 Mobile Safari/537.36";
const INSTAGRAM = `${IPHONE} Instagram 350.0.0.0`;
const FACEBOOK = `${IPHONE} [FBAN/FBIOS;FBAV/490.0]`;

describe("platform detection", () => {
  it("recognises iPhone, and iPad in desktop mode (a Mac with touch)", () => {
    expect(isIOS(IPHONE, 5)).toBe(true);
    expect(isIOS(IPAD_DESKTOP_MODE, 5)).toBe(true);
    expect(isIOS(IPAD_DESKTOP_MODE, 0)).toBe(false); // a real Mac
    expect(isIOS(ANDROID_CHROME, 5)).toBe(false);
  });
  it("spots in-app browsers that cannot install web apps", () => {
    expect(isInAppBrowser(INSTAGRAM)).toBe(true);
    expect(isInAppBrowser(FACEBOOK)).toBe(true);
    expect(isInAppBrowser(ANDROID_WEBVIEW)).toBe(true);
    expect(isInAppBrowser(ANDROID_CHROME)).toBe(false);
    expect(isInAppBrowser(IPHONE)).toBe(false);
  });
});

describe("snooze", () => {
  afterEach(() => localStorage.clear());
  it("hides the card for two weeks after Not now", () => {
    expect(readSnoozedUntil()).toBe(0);
    snoozeInstall(1_000);
    expect(readSnoozedUntil()).toBe(1_000 + SNOOZE_MS);
  });
});

describe("install prompt", () => {
  it("keeps Chromium's event, prompts once, and reports the choice", async () => {
    startInstallListener();
    startInstallListener(); // idempotent
    const prompt = vi.fn(async () => {});
    const e = Object.assign(new Event("beforeinstallprompt", { cancelable: true }), {
      prompt,
      userChoice: Promise.resolve({ outcome: "accepted" as const }),
    });
    window.dispatchEvent(e);
    expect(e.defaultPrevented).toBe(true); // no browser mini-infobar
    await expect(promptInstall()).resolves.toBe(true);
    expect(prompt).toHaveBeenCalledTimes(1);
    await expect(promptInstall()).resolves.toBe(false); // the event can only prompt once
  });
});

describe("review badge", () => {
  afterEach(() => {
    delete (navigator as unknown as Record<string, unknown>).setAppBadge;
    delete (navigator as unknown as Record<string, unknown>).clearAppBadge;
  });
  it("shows the due count, capped at 99, and clears it at zero", () => {
    const set = vi.fn(async () => {});
    const clear = vi.fn(async () => {});
    Object.assign(navigator, { setAppBadge: set, clearAppBadge: clear });
    setReviewBadge(7);
    setReviewBadge(250);
    setReviewBadge(0);
    expect(set.mock.calls).toEqual([[7], [99]]);
    expect(clear).toHaveBeenCalledTimes(1);
  });
  it("does nothing where badges are not supported", () => {
    expect(() => setReviewBadge(3)).not.toThrow();
  });
});
