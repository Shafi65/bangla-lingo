// The one place that knows where recorded clips are served from.
//
// Default: same origin, under /audio (web/public/audio). Set NEXT_PUBLIC_AUDIO_BASE at build time to
// serve them from another host or path instead, e.g. "https://cdn.example.org/clips" (no trailing slash
// needed). Every clip URL in the app (playback, waveform fetch, offline download, cache listing) goes
// through audioUrl() / clipFromUrl(), so changing this one value moves them all.
// The service worker (public/sw.js) still only intercepts same-origin /audio/ requests; see
// docs/AUDIO.md before pointing this at another origin.

export const DEFAULT_AUDIO_BASE = "/audio";

/** Cleans a configured base: trims space and trailing slashes; empty or unusable falls back to /audio. */
export function normalizeAudioBase(raw: string | undefined | null): string {
  const v = (raw ?? "").trim().replace(/\/+$/, "");
  if (!v) return DEFAULT_AUDIO_BASE;
  if (/^https?:\/\//i.test(v)) return v;
  if (v.startsWith("/") && !v.startsWith("//")) return v;
  return DEFAULT_AUDIO_BASE;
}

/** Process-wide base. Read as a literal so Next inlines it at build time. */
export const AUDIO_BASE = normalizeAudioBase(process.env.NEXT_PUBLIC_AUDIO_BASE);

/** URL of a clip file for a given base (pure; used by tests). */
export const audioUrlFor = (base: string, file: string) => `${base}/${file}`;

/** URL of a clip file, e.g. "<sha1>.mp3" -> "/audio/<sha1>.mp3". */
export const audioUrl = (file: string) => audioUrlFor(AUDIO_BASE, file);

/** The clip file name inside a URL under `base`, or null if the URL is not one of our clips. */
export function clipFromUrlFor(base: string, url: string, origin = "http://localhost"): string | null {
  let u: URL;
  let b: URL;
  try {
    u = new URL(url, origin);
    b = new URL(base, origin);
  } catch {
    return null;
  }
  if (u.origin !== b.origin) return null;
  const prefix = b.pathname.replace(/\/+$/, "") + "/";
  if (!u.pathname.startsWith(prefix)) return null;
  const rest = u.pathname.slice(prefix.length);
  if (!rest) return null;
  try {
    return decodeURIComponent(rest);
  } catch {
    return null;
  }
}

export const clipFromUrl = (url: string) =>
  clipFromUrlFor(AUDIO_BASE, url, typeof location !== "undefined" ? location.origin : undefined);

/**
 * Set a clip's speed without the chipmunk/drawl effect: slowed clips keep the speaker's natural
 * pitch. Older Safari only knows the prefixed flag; browsers with neither just change the pitch.
 */
export function setRate(a: HTMLMediaElement, rate: number): void {
  const m = a as HTMLMediaElement & { webkitPreservesPitch?: boolean; mozPreservesPitch?: boolean };
  try {
    m.preservesPitch = true;
    m.webkitPreservesPitch = true;
    m.mozPreservesPitch = true;
  } catch {
    // read-only in some old engines: pitch shifts slightly, which is harmless
  }
  a.playbackRate = rate;
}
