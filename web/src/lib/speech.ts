import { useSyncExternalStore } from "react";
import { letterAudioKey, letterName } from "./letterNames";
import { progressStore, type TtsSpeed, type VoiceChoice, TTS_RATES } from "./progress";

// Bengali audio. Two sources, in order:
//   1. Pre-generated clips (web/public/audio/*.mp3) listed in the manifest that
//      next.config.ts inlines at build time (content/audio/manifest.json). Two recorded voices:
//      "nabanita" (female, the default: the manifest's top-level `items`) and "pradeep" (male: `voices`).
//   2. The browser's Web Speech API, only with a real Bengali voice.
// Which recorded voice plays: a dialogue or story line uses its speaker's voice (content/audio/cast.json);
// anything else follows Settings → Voice (female / male / mix). If the wanted voice has no clip for the
// text, the default voice's clip plays, and without one the device voice.
// Everything is guarded so it is safe to import on the server.

// ---------------------------------------------------------------------------
// Recorded clips

interface AudioManifest {
  voice: string | null;
  items: Record<string, string>;
  voices: Record<string, { items: Record<string, string> }>;
}

function loadManifest(): AudioManifest {
  try {
    const m = JSON.parse(process.env.BL_AUDIO_MANIFEST || "{}") as Partial<AudioManifest>;
    return { voice: m.voice ?? null, items: m.items ?? {}, voices: m.voices ?? {} };
  } catch {
    return { voice: null, items: {}, voices: {} };
  }
}

const MANIFEST = loadManifest();

/** The recorded voices. `nabanita` is the default voice. */
export type VoiceName = "nabanita" | "pradeep";
export const DEFAULT_VOICE: VoiceName = "nabanita";
/** Azure voice behind each name (the key of the manifest's `voices` map for the non-default voice). */
export const AZURE_VOICES: Record<VoiceName, string> = {
  nabanita: "bn-BD-NabanitaNeural",
  pradeep: "bn-BD-PradeepNeural",
};

/** Clip file of a voice for a manifest key. The default voice is the manifest's top-level `items`. */
function clipOf(key: string, voice: VoiceName): string | undefined {
  return voice === DEFAULT_VOICE ? MANIFEST.items[key] : MANIFEST.voices[AZURE_VOICES[voice]]?.items?.[key];
}

/** Number of recorded clips per voice shipped with this build. */
export const recordedClipCounts: Record<VoiceName, number> = {
  nabanita: Object.keys(MANIFEST.items).length,
  pradeep: Object.keys(MANIFEST.voices[AZURE_VOICES.pradeep]?.items ?? {}).length,
};

// ---------------------------------------------------------------------------
// Cast: speaker -> voice (content/audio/cast.json, inlined by next.config.ts)

interface Cast {
  default: VoiceName;
  speakers: Map<string, VoiceName>;
}

const isVoice = (v: unknown): v is VoiceName => v === "nabanita" || v === "pradeep";

/** Same matching as content/scripts/gen-audio.mjs (speakerKey): case-insensitive, a trailing "(note)" ignored. */
export const speakerKey = (s: string) =>
  s.normalize("NFC").replace(/\s*\([^)]*\)\s*$/, "").trim().replace(/\s+/g, " ").toLowerCase();

export function parseCast(raw: unknown): Cast {
  const c = (raw ?? {}) as { default?: unknown; speakers?: unknown };
  const speakers = new Map<string, VoiceName>();
  if (c.speakers && typeof c.speakers === "object") {
    for (const [label, v] of Object.entries(c.speakers)) if (isVoice(v) && speakerKey(label)) speakers.set(speakerKey(label), v);
  }
  return { default: isVoice(c.default) ? c.default : DEFAULT_VOICE, speakers };
}

function loadCast(): Cast {
  try {
    return parseCast(JSON.parse(process.env.BL_AUDIO_CAST || "{}"));
  } catch {
    return parseCast({});
  }
}

const CAST = loadCast();

/** The voice for a speaker label; unknown or missing labels get the default voice. */
export function castVoice(speaker: string | undefined, cast: Cast = CAST): VoiceName {
  return (speaker ? cast.speakers.get(speakerKey(speaker)) : undefined) ?? cast.default;
}

/** "Mix": a fixed pick per text (FNV-1a hash, even/odd), so the same text always has the same voice. */
export function mixVoice(bn: string): VoiceName {
  let h = 0x811c9dc5;
  for (const ch of audioKeyOf(bn)) {
    h ^= ch.codePointAt(0)!;
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h % 2 === 0 ? "nabanita" : "pradeep";
}

/** The voice a learner's setting asks for (for text without a speaker). */
export function voiceForChoice(choice: VoiceChoice, bn: string): VoiceName {
  return choice === "male" ? "pradeep" : choice === "mix" ? mixVoice(bn) : "nabanita";
}

/** Same normalisation as content/scripts/gen-audio.mjs. */
function audioKeyOf(s: string) {
  return s.normalize("NFC").trim();
}
const audioKey = audioKeyOf;

/** Number of recorded clips of the default voice shipped with this build (what Settings → Audio counts). */
export const recordedClipCount = Object.keys(MANIFEST.items).length;
export const recordedVoice = MANIFEST.voice;

/**
 * `letter: true` means `bn` is shown as a letter on its own (script lessons, /write, the guide): a
 * letter or sign from content/script/letter-names.json then plays its name clip ("letter:ক" → kɔ),
 * falling back to the plain clip, then to a device voice saying the name. Other text is unaffected.
 * Letter names exist in the default voice only.
 *
 * `speaker` is the label of whoever says the line (dialogue, reading, story): the cast decides the voice
 * and Settings → Voice is ignored. `onDevice` is called when the device voice ends up speaking (no clip,
 * or the clip could not be played), so a button can say so.
 */
export interface SpeakOptions {
  slow?: boolean;
  letter?: boolean;
  speaker?: string;
  onDevice?: () => void;
}

/** What decides the voice for resolveSpeech: a speaker, else the learner's choice (default: current setting). */
export interface VoiceSelect {
  speaker?: string;
  choice?: VoiceChoice;
}

/**
 * The clip to play (if any), the voice it is in, and the text a device voice would say.
 * Order: the wanted voice's clip, then the default voice's clip, then nothing (device voice).
 */
export function resolveClip(
  bn: string,
  letter = false,
  { speaker, choice }: VoiceSelect = {},
): { file: string | undefined; text: string; voice: VoiceName | undefined } {
  const k = audioKey(bn);
  const name = letter ? letterName(k) : undefined;
  if (name) {
    const file = MANIFEST.items[letterAudioKey(k)] ?? MANIFEST.items[k];
    return { file, text: name.say, voice: file ? DEFAULT_VOICE : undefined };
  }
  const want = speaker ? castVoice(speaker) : voiceForChoice(choice ?? currentChoice(), k);
  for (const v of want === DEFAULT_VOICE ? [DEFAULT_VOICE] : [want, DEFAULT_VOICE]) {
    const file = clipOf(k, v);
    if (file) return { file, text: bn, voice: v };
  }
  return { file: undefined, text: bn, voice: undefined };
}

/** `resolveClip` without the voice: the clip to play (if any) and the text a device voice would say. */
export function resolveSpeech(bn: string, letter = false, select: VoiceSelect = {}): { file: string | undefined; text: string } {
  const { file, text } = resolveClip(bn, letter, select);
  return { file, text };
}

function currentChoice(): VoiceChoice {
  return progressStore.get().settings.voice;
}

export function hasRecording(bn: string, { letter = false, speaker }: { letter?: boolean; speaker?: string } = {}): boolean {
  return resolveSpeech(bn, letter, { speaker }).file !== undefined;
}

/** Playback rates for recorded clips (natural speed = 1). */
const CLIP_RATES: Record<TtsSpeed, number> = { slow: 0.8, normal: 1, fast: 1.15 };
const SLOW_FACTOR = 0.75;

let audioEl: HTMLAudioElement | null = null;

/** Plays a clip; calls `onFail` if the file can't be loaded or decoded. */
function playClip(file: string, rate: number, onFail: () => void) {
  if (!audioEl) {
    audioEl = new Audio();
    audioEl.preload = "auto";
  }
  const a = audioEl;
  const s = synth();
  if (s && (s.speaking || s.pending)) s.cancel();
  a.pause();
  const src = `/audio/${file}`;
  if (!a.src.endsWith(src)) a.src = src;
  a.currentTime = 0;
  a.playbackRate = rate;
  a.onerror = () => {
    a.onerror = null;
    onFail();
  };
  a.play().catch((err: DOMException) => {
    // NotAllowedError = autoplay blocked (no user gesture yet); the play button still works.
    // AbortError = interrupted by a newer play() call.
    if (err?.name !== "NotAllowedError" && err?.name !== "AbortError") onFail();
  });
}

// ---------------------------------------------------------------------------
// Web Speech fallback

function synth(): SpeechSynthesis | undefined {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) {
    return undefined;
  }
  return window.speechSynthesis;
}

const normLang = (l: string) => l.replace("_", "-").toLowerCase();

/** Best Bengali voice: bn-BD, then bn-IN, then any "bn*". Never a non-Bengali voice. */
export function getBengaliVoice(): SpeechSynthesisVoice | undefined {
  const voices = synth()?.getVoices() ?? [];
  return (
    voices.find((v) => normLang(v.lang) === "bn-bd") ??
    voices.find((v) => normLang(v.lang) === "bn-in") ??
    voices.find((v) => normLang(v.lang).startsWith("bn"))
  );
}

const VOICE_WAIT_MS = 1500;
let voicesSettled = false;
let voicesPromise: Promise<void> | null = null;
const voiceListeners = new Set<() => void>();

/** Resolves once the voice list has loaded, or after ~1.5 s. */
function voicesReady(): Promise<void> {
  const s = synth();
  if (!s) {
    voicesSettled = true;
    return Promise.resolve();
  }
  if (voicesPromise) return voicesPromise;
  voicesPromise = new Promise<void>((resolve) => {
    const finish = () => {
      if (voicesSettled) return;
      voicesSettled = true;
      s.removeEventListener("voiceschanged", onChange);
      window.clearInterval(poll);
      window.clearTimeout(timer);
      voiceListeners.forEach((l) => l());
      resolve();
    };
    // Some engines fire voiceschanged more than once; a Bengali voice ends the wait early.
    const onChange = () => {
      voiceListeners.forEach((l) => l());
      if (getBengaliVoice()) finish();
    };
    s.addEventListener("voiceschanged", onChange);
    const poll = window.setInterval(() => {
      if (getBengaliVoice()) finish();
    }, 100);
    const timer = window.setTimeout(finish, VOICE_WAIT_MS);
    if (getBengaliVoice()) finish();
  });
  return voicesPromise;
}

// Keep a reference so the utterance isn't garbage-collected mid-speech (Chrome).
let current: SpeechSynthesisUtterance | null = null;
let pendingTimer: number | undefined;

function speakWithVoice(bn: string, rate: number) {
  const s = synth();
  const voice = getBengaliVoice();
  if (!s || !voice) return;
  const u = new SpeechSynthesisUtterance(bn);
  u.voice = voice;
  u.lang = voice.lang.replace("_", "-");
  u.rate = rate;
  u.onerror = (e) => {
    if (e.error !== "interrupted" && e.error !== "canceled") {
      console.warn(`[speech] could not speak "${bn}": ${e.error}`);
    }
  };
  u.onend = () => {
    if (current === u) current = null;
  };
  current = u;
  if (s.paused) s.resume();
  s.speak(u);
}

function speakSynth(bn: string, rate: number) {
  const s = synth();
  if (!s) return;
  window.clearTimeout(pendingTimer);
  const go = () => {
    // Chrome can drop an utterance queued right after cancel(), so only cancel
    // when something is actually playing and give the engine a moment.
    if (s.speaking || s.pending) {
      s.cancel();
      pendingTimer = window.setTimeout(() => speakWithVoice(bn, rate), 80);
    } else {
      speakWithVoice(bn, rate);
    }
  };
  // Speak synchronously when we can, so it stays inside the user's tap (iOS).
  if (getBengaliVoice() || voicesSettled) go();
  else void voicesReady().then(go);
}

// ---------------------------------------------------------------------------
// Public API

/**
 * Speak Bengali text at the learner's chosen speed (`slow` = slower still).
 * Uses a recorded clip when there is one (the speaker's voice, or the one chosen in Settings → Voice),
 * else a device Bengali voice. Returns false when neither is (or may become) available.
 */
export function speak(bn: string, { slow = false, letter = false, speaker, onDevice }: SpeakOptions = {}): boolean {
  if (typeof window === "undefined") return false;
  const speed = progressStore.get().settings.ttsSpeed;
  const synthRate = TTS_RATES[speed] * (slow ? 0.7 : 1);
  const { file, text } = resolveSpeech(bn, letter, { speaker });
  const device = () => {
    speakSynth(text, synthRate);
    onDevice?.();
  };
  if (file) {
    playClip(file, CLIP_RATES[speed] * (slow ? SLOW_FACTOR : 1), device);
    return true;
  }
  if (!synth() || (voicesSettled && !getBengaliVoice())) return false;
  device();
  return true;
}

/** A line for speakQueue: plain text, or text with the speaker whose voice says it. */
export type QueueLine = string | { bn: string; speaker?: string };

/**
 * Speak several lines one after another (a dialogue), each in its speaker's voice. Lines that cannot be
 * spoken are skipped. Starting any other clip, or calling the returned `stop`,
 * ends the queue. `onLine(i)` fires as each line starts; `onEnd` once at the end.
 */
export function speakQueue(
  lines: readonly QueueLine[],
  { onLine, onEnd }: { onLine?: (i: number) => void; onEnd?: () => void } = {},
): () => void {
  let stopped = false;
  const finish = () => {
    if (stopped) return;
    stopped = true;
    onEnd?.();
  };
  const stop = () => {
    if (stopped) return;
    audioEl?.pause();
    synth()?.cancel();
    finish();
  };
  const waitFor = (text: string, speaker?: string) =>
    new Promise<boolean>((resolve) => {
      // resolves true when the line finished by itself, false when something interrupted it
      const clip = resolveSpeech(text, false, { speaker }).file && audioEl;
      if (clip) {
        const a = clip;
        const done = (ok: boolean) => {
          a.removeEventListener("ended", onEnded);
          a.removeEventListener("playing", onPlaying);
          a.removeEventListener("pause", onPause);
          a.removeEventListener("error", onErr);
          window.clearTimeout(guard);
          resolve(ok);
        };
        const onEnded = () => done(true);
        let started = false; // a pause fired by the clip swap before playback begins is not an interruption
        const onPlaying = () => {
          started = true;
        };
        const onPause = () => {
          if (started && !a.ended) done(false);
        };
        const onErr = () => done(false);
        a.addEventListener("ended", onEnded);
        a.addEventListener("playing", onPlaying);
        a.addEventListener("pause", onPause);
        a.addEventListener("error", onErr);
        const guard = window.setTimeout(() => done(false), 30_000);
        return;
      }
      // Device voice: poll until the engine goes quiet.
      const s = synth();
      let ticks = 0;
      const poll = window.setInterval(() => {
        ticks++;
        const busy = !!s && (s.speaking || s.pending);
        if ((!busy && ticks > 3) || ticks > 300) {
          window.clearInterval(poll);
          resolve(!stopped);
        }
      }, 100);
    });
  void (async () => {
    for (let i = 0; i < lines.length && !stopped; i++) {
      onLine?.(i);
      const line = typeof lines[i] === "string" ? { bn: lines[i] as string, speaker: undefined } : (lines[i] as { bn: string; speaker?: string });
      if (!speak(line.bn, { speaker: line.speaker })) continue;
      if (!(await waitFor(line.bn, line.speaker))) break;
      if (!stopped) await new Promise((r) => window.setTimeout(r, 250));
    }
    finish();
  })();
  return stop;
}

// ---------------------------------------------------------------------------
// React hooks

/** "pending" while the device voice list is still loading. */
export type AudioAvailability = "yes" | "no" | "pending";

function subscribe(cb: () => void) {
  const s = synth();
  if (!s) return () => {};
  voiceListeners.add(cb);
  s.addEventListener("voiceschanged", cb);
  void voicesReady();
  return () => {
    voiceListeners.delete(cb);
    s.removeEventListener("voiceschanged", cb);
  };
}

function voiceState(): AudioAvailability {
  if (getBengaliVoice()) return "yes";
  return voicesSettled || !synth() ? "no" : "pending";
}

/** Reactive: whether this device has a Bengali voice. */
export function useBengaliVoice(): AudioAvailability {
  return useSyncExternalStore(subscribe, voiceState, () => "pending");
}

/** Reactive: true once a Bengali voice is available on this device. */
export function useHasBengaliVoice(): boolean {
  return useBengaliVoice() === "yes";
}

const subscribeProgress = (cb: () => void) => progressStore.subscribe(cb);

/** The learner's Settings → Voice choice, reactive. */
function useVoiceChoice(): VoiceChoice {
  return useSyncExternalStore(
    subscribeProgress,
    () => progressStore.get().settings.voice,
    () => "female" as VoiceChoice,
  );
}

/** Reactive, per text: can `speak(bn, { letter, speaker })` produce sound (recorded clip or device voice)? */
export function useCanSpeak(bn: string, { letter = false, speaker }: { letter?: boolean; speaker?: string } = {}): AudioAvailability {
  const voice = useBengaliVoice();
  const choice = useVoiceChoice();
  return resolveSpeech(bn, letter, { speaker, choice }).file ? "yes" : voice;
}

/** Name and language of the device voice that would be used, or null. */
export function useDeviceVoice(): { name: string; lang: string } | null {
  const id = useSyncExternalStore(
    subscribe,
    () => {
      const v = getBengaliVoice();
      return v ? `${v.lang}\u0000${v.name}` : "";
    },
    () => "",
  );
  if (!id) return null;
  const [lang, name] = id.split("\u0000");
  return { name, lang };
}
