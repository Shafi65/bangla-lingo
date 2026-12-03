// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_SETTINGS, LocalStorageProgressStore, sanitizeSettings, VOICE_CHOICES } from "@/lib/progress";
import { mergeSettings } from "@/lib/sync/merge";
import { restamp } from "@/lib/sync/adapters";
import { parseSettingsDoc } from "@/lib/sync/codec";

const P = "bn-BD-PradeepNeural";
const MANIFEST = {
  voice: "bn-BD-NabanitaNeural",
  items: { "আমি": "n-ami.mp3", "তুমি": "n-tumi.mp3", "সে": "n-se.mp3", "letter:ক": "n-letter-ko.mp3", "ক": "n-ko.mp3" },
  voices: { [P]: { items: { "আমি": "p-ami.mp3", "সে": "p-se.mp3" } } },
};
const CAST = { default: "nabanita", speakers: { Rafi: "pradeep", Nadia: "nabanita", "Rickshaw puller": "pradeep" } };

async function load(manifest: unknown = MANIFEST) {
  vi.resetModules();
  vi.stubEnv("BL_AUDIO_MANIFEST", JSON.stringify(manifest));
  vi.stubEnv("BL_AUDIO_CAST", JSON.stringify(CAST));
  vi.stubEnv("BL_LETTER_NAMES", JSON.stringify({ ক: { glyph: "ক", label: "ক", tr: "ko", say: "কো" } }));
  const speech = await import("../src/lib/speech");
  const progress = await import("../src/lib/progress");
  return { speech, progress };
}

beforeEach(() => window.localStorage.clear());
afterEach(() => vi.unstubAllEnvs());

describe("Settings → Voice", () => {
  it("defaults to female and only accepts the three values", () => {
    expect(DEFAULT_SETTINGS.voice).toBe("female");
    expect(VOICE_CHOICES).toEqual(["female", "male", "mix"]);
    for (const v of VOICE_CHOICES) expect(sanitizeSettings({ voice: v }).voice).toBe(v);
    for (const junk of ["", "Male", 3, null, undefined, {}]) expect(sanitizeSettings({ voice: junk }).voice).toBe("female");
  });

  it("is stored with the other settings and survives a reload; an old blob without it gets the default", () => {
    const s = new LocalStorageProgressStore();
    s.updateSettings({ voice: "mix" });
    expect(new LocalStorageProgressStore().get().settings.voice).toBe("mix");
    window.localStorage.setItem("banglalingo.progress.v1", JSON.stringify({ version: 1, xp: 5, settings: { ttsSpeed: "slow" } }));
    expect(new LocalStorageProgressStore().get().settings.voice).toBe("female");
  });

  it("syncs like every other key: last writer wins by its own change time, and stamps are per key", () => {
    const local = { settings: { ...DEFAULT_SETTINGS, voice: "male" as const }, stamps: { voice: 10 } };
    const remote = { settings: { ...DEFAULT_SETTINGS, voice: "mix" as const, ttsSpeed: "slow" as const }, stamps: { voice: 20, ttsSpeed: 5 } };
    const m = mergeSettings(local, remote);
    expect(m.settings.voice).toBe("mix");
    expect(m.settings.ttsSpeed).toBe("slow");
    expect(m.stamps).toEqual({ voice: 20, ttsSpeed: 5 });
    // tie: this device's value wins
    expect(mergeSettings({ ...local, stamps: { voice: 20 } }, remote).settings.voice).toBe("male");
    // a fresh device (stamp 0) never overwrites the account's choice
    expect(mergeSettings({ settings: { ...DEFAULT_SETTINGS }, stamps: {} }, remote).settings.voice).toBe("mix");
    expect(restamp({ snapshot: null, stamps: {} }, { ...DEFAULT_SETTINGS, voice: "male" }, 99).stamps).toEqual({ voice: 99 });
    expect(restamp({ snapshot: null, stamps: {} }, { ...DEFAULT_SETTINGS }, 99).stamps).toEqual({});
  });

  it("is sanitized when it comes from the server", () => {
    expect(parseSettingsDoc({ settings: { voice: "robot" }, stamps: { voice: 3 } })?.settings.voice).toBe("female");
    expect(parseSettingsDoc({ settings: { voice: "male" }, stamps: { voice: 3 } })).toMatchObject({ settings: { voice: "male" }, stamps: { voice: 3 } });
  });
});

describe("which clip plays", () => {
  it("female: the default clip; male: Pradeep's where it exists, else the default clip", async () => {
    const { speech } = await load();
    expect(speech.resolveClip("আমি", false, { choice: "female" })).toMatchObject({ file: "n-ami.mp3", voice: "nabanita" });
    expect(speech.resolveClip("আমি", false, { choice: "male" })).toMatchObject({ file: "p-ami.mp3", voice: "pradeep" });
    expect(speech.resolveClip("তুমি", false, { choice: "male" })).toMatchObject({ file: "n-tumi.mp3", voice: "nabanita" });
  });

  it("falls back to the device voice (no file) when neither clip exists, and never plays the other voice's clip for female", async () => {
    const { speech } = await load();
    expect(speech.resolveClip("অজানা", false, { choice: "male" }).file).toBeUndefined();
    const { speech: onlyMale } = await load({ voice: "bn-BD-NabanitaNeural", items: {}, voices: { [P]: { items: { "আমি": "p-ami.mp3" } } } });
    expect(onlyMale.resolveClip("আমি", false, { choice: "female" }).file).toBeUndefined();
    expect(onlyMale.resolveClip("আমি", false, { choice: "male" }).file).toBe("p-ami.mp3");
  });

  it("mix: deterministic per text, uses both voices, and falls back like the others", async () => {
    const { speech } = await load();
    const texts = Array.from({ length: 60 }, (_, i) => `শব্দ${i}`);
    const picks = texts.map((t) => speech.mixVoice(t));
    expect(texts.map((t) => speech.mixVoice(t))).toEqual(picks); // stable
    expect(speech.mixVoice(" আমি ")).toBe(speech.mixVoice("আমি")); // same key as the manifest's
    const male = picks.filter((p) => p === "pradeep").length;
    expect(male).toBeGreaterThan(15);
    expect(male).toBeLessThan(45);
    for (const t of ["আমি", "তুমি", "সে"]) {
      const r = speech.resolveClip(t, false, { choice: "mix" });
      expect(r.file).toBeDefined(); // always something to play: the picked voice or the default clip
      if (speech.mixVoice(t) === "nabanita") expect(r.voice).toBe("nabanita");
    }
  });

  it("a speaker's voice overrides the setting", async () => {
    const { speech } = await load();
    expect(speech.resolveClip("আমি", false, { speaker: "Rafi", choice: "female" })).toMatchObject({ file: "p-ami.mp3", voice: "pradeep" });
    expect(speech.resolveClip("আমি", false, { speaker: "Nadia", choice: "male" })).toMatchObject({ file: "n-ami.mp3", voice: "nabanita" });
    // speaker's clip missing -> the default clip
    expect(speech.resolveClip("তুমি", false, { speaker: "Rafi" })).toMatchObject({ file: "n-tumi.mp3", voice: "nabanita" });
    // unknown speaker -> default voice, whatever the setting
    expect(speech.resolveClip("আমি", false, { speaker: "Stranger", choice: "male" })).toMatchObject({ file: "n-ami.mp3" });
    // nothing at all -> device voice
    expect(speech.resolveClip("অজানা", false, { speaker: "Rafi" }).file).toBeUndefined();
  });

  it("without a speaker the setting in the progress store is used", async () => {
    const { speech, progress } = await load();
    progress.progressStore.updateSettings({ voice: "male" });
    expect(speech.resolveClip("আমি").file).toBe("p-ami.mp3");
    progress.progressStore.updateSettings({ voice: "female" });
    expect(speech.resolveClip("আমি").file).toBe("n-ami.mp3");
  });

  it("letter names stay in the default voice", async () => {
    const { speech } = await load();
    expect(speech.resolveClip("ক", true, { choice: "male" })).toMatchObject({ file: "n-letter-ko.mp3", voice: "nabanita" });
  });

  it("an old manifest without `voices` keeps working as the default voice", async () => {
    const { speech } = await load({ voice: "bn-BD-NabanitaNeural", items: { "আমি": "n-ami.mp3" } });
    for (const choice of ["female", "male", "mix"] as const) expect(speech.resolveClip("আমি", false, { choice }).file).toBe("n-ami.mp3");
    expect(speech.recordedClipCounts).toEqual({ nabanita: 1, pradeep: 0 });
  });
});

describe("speak()", () => {
  it("plays the speaker's clip and reports onDevice only when a device voice speaks", async () => {
    const { speech } = await load();
    const play = vi.fn(() => Promise.resolve());
    class FakeAudio {
      src = "";
      currentTime = 0;
      playbackRate = 1;
      preload = "";
      onerror: (() => void) | null = null;
      pause() {}
      play = play;
    }
    vi.stubGlobal("Audio", FakeAudio);
    const onDevice = vi.fn();
    expect(speech.speak("আমি", { speaker: "Rafi", onDevice })).toBe(true);
    expect(play).toHaveBeenCalledTimes(1);
    expect(onDevice).not.toHaveBeenCalled();
    // no clip and no speechSynthesis in jsdom: nothing plays, no hint
    expect(speech.speak("অজানা", { onDevice })).toBe(false);
    expect(onDevice).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });

  it("a clip that fails to load falls back to the device voice and says so", async () => {
    const { speech } = await load();
    const speakFn = vi.fn();
    vi.stubGlobal("speechSynthesis", {
      speaking: false, pending: false, paused: false, cancel() {}, resume() {}, speak: speakFn,
      getVoices: () => [{ lang: "bn-BD", name: "Test" }], addEventListener() {}, removeEventListener() {},
    });
    vi.stubGlobal("SpeechSynthesisUtterance", class { constructor(public text: string) {} });
    Object.defineProperty(window, "speechSynthesis", { value: (globalThis as { speechSynthesis: unknown }).speechSynthesis, configurable: true });
    let fail: (() => void) | null = null;
    vi.stubGlobal("Audio", class {
      src = ""; currentTime = 0; playbackRate = 1; preload = "";
      set onerror(f: (() => void) | null) { fail = f; }
      pause() {}
      play() { return Promise.resolve(); }
    });
    const onDevice = vi.fn();
    speech.speak("আমি", { onDevice });
    fail!();
    await new Promise((r) => setTimeout(r, 0));
    expect(onDevice).toHaveBeenCalledTimes(1);
    vi.unstubAllGlobals();
    delete (window as { speechSynthesis?: unknown }).speechSynthesis;
  });
});

describe("lazy male voice index", () => {
  const URL_ = "/audio-index/pradeep.abc.json";
  async function loadLazy() {
    vi.resetModules();
    vi.stubEnv("BL_AUDIO_MANIFEST", JSON.stringify({ voice: "bn-BD-NabanitaNeural", items: MANIFEST.items }));
    vi.stubEnv("BL_AUDIO_VOICES", JSON.stringify({ pradeep: { url: URL_, count: 2 } }));
    vi.stubEnv("BL_AUDIO_CAST", JSON.stringify(CAST));
    vi.stubEnv("BL_LETTER_NAMES", "{}");
    return import("../src/lib/speech");
  }

  it("is not in memory until asked for, then resolves male clips; fetched once", async () => {
    const speech = await loadLazy();
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ voice: P, items: { "আমি": "p-ami.mp3" } })));
    vi.stubGlobal("fetch", fetchMock);
    expect(speech.recordedClipCounts.pradeep).toBe(2);
    expect(speech.voiceReady("pradeep")).toBe(false);
    expect(speech.resolveClip("আমি", false, { choice: "male" })).toMatchObject({ file: "n-ami.mp3", voice: "nabanita" });
    expect(fetchMock).not.toHaveBeenCalled();
    await Promise.all([speech.ensureVoice("pradeep"), speech.ensureVoice("pradeep")]);
    speech.prefetchSpeakerVoices(["Rafi"]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith(URL_);
    expect(speech.resolveClip("আমি", false, { choice: "male" })).toMatchObject({ file: "p-ami.mp3", voice: "pradeep" });
    vi.unstubAllGlobals();
  });

  it("only fetches for Male/Mix or a male speaker, never for the default voice", async () => {
    const speech = await loadLazy();
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ items: {} })));
    vi.stubGlobal("fetch", fetchMock);
    speech.prefetchForChoice("female");
    speech.prefetchSpeakerVoices(["Nadia", undefined, "Stranger"]);
    expect(fetchMock).not.toHaveBeenCalled();
    speech.prefetchSpeakerVoices(["Rafi"]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    vi.unstubAllGlobals();
  });

  it("a failed fetch falls back to the default voice and can be retried", async () => {
    const speech = await loadLazy();
    vi.stubGlobal("fetch", vi.fn(async () => new Response("", { status: 500 })));
    expect(await speech.ensureVoice("pradeep")).toBe(false);
    expect(speech.resolveClip("আমি", false, { choice: "male" }).file).toBe("n-ami.mp3");
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ items: { "আমি": "p-ami.mp3" } }))));
    expect(await speech.ensureVoice("pradeep")).toBe(true);
    vi.unstubAllGlobals();
  });
});
