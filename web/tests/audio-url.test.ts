import { afterEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_AUDIO_BASE, audioUrlFor, clipFromUrlFor, normalizeAudioBase } from "@/lib/audio-url";

afterEach(() => vi.unstubAllEnvs());

async function load() {
  vi.resetModules();
  return import("@/lib/audio-url");
}

describe("audio base", () => {
  it("defaults to same-origin /audio", async () => {
    vi.stubEnv("NEXT_PUBLIC_AUDIO_BASE", "");
    const m = await load();
    expect(m.AUDIO_BASE).toBe("/audio");
    expect(m.audioUrl("abc.mp3")).toBe("/audio/abc.mp3");
    expect(DEFAULT_AUDIO_BASE).toBe("/audio");
  });

  it("takes NEXT_PUBLIC_AUDIO_BASE, ignoring trailing slashes and spaces", async () => {
    vi.stubEnv("NEXT_PUBLIC_AUDIO_BASE", " https://cdn.example.org/clips/ ");
    const m = await load();
    expect(m.AUDIO_BASE).toBe("https://cdn.example.org/clips");
    expect(m.audioUrl("abc.mp3")).toBe("https://cdn.example.org/clips/abc.mp3");
  });

  it("normalizes odd values", () => {
    expect(normalizeAudioBase(undefined)).toBe("/audio");
    expect(normalizeAudioBase("/media/audio//")).toBe("/media/audio");
    expect(normalizeAudioBase("cdn.example.org/x")).toBe("/audio");
    expect(normalizeAudioBase("//evil.example/x")).toBe("/audio");
    expect(normalizeAudioBase("javascript:alert(1)")).toBe("/audio");
  });

  it("builds URLs for any base", () => {
    expect(audioUrlFor("/audio", "a.mp3")).toBe("/audio/a.mp3");
    expect(audioUrlFor("https://h.example/c", "a.mp3")).toBe("https://h.example/c/a.mp3");
  });
});

describe("clipFromUrlFor", () => {
  const O = "https://app.example";
  it("reads the file name under a same-origin base", () => {
    expect(clipFromUrlFor("/audio", `${O}/audio/a%20b.mp3`, O)).toBe("a b.mp3");
    expect(clipFromUrlFor("/audio", "/audio/x.mp3", O)).toBe("x.mp3");
  });
  it("reads the file name under an external base, and only there", () => {
    const base = "https://cdn.example.org/clips";
    expect(clipFromUrlFor(base, `${base}/x.mp3`, O)).toBe("x.mp3");
    expect(clipFromUrlFor(base, `${O}/audio/x.mp3`, O)).toBeNull();
    expect(clipFromUrlFor(base, "https://cdn.example.org/other/x.mp3", O)).toBeNull();
  });
  it("rejects the folder itself and the voice index", () => {
    expect(clipFromUrlFor("/audio", `${O}/audio/`, O)).toBeNull();
    expect(clipFromUrlFor("/audio", `${O}/audio-index/pradeep.abc.json`, O)).toBeNull();
  });
});
