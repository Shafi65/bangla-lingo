// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { setRate } from "@/lib/audio-url";

describe("setRate", () => {
  it("slows a clip while keeping its natural pitch", () => {
    const a = document.createElement("audio") as HTMLAudioElement & { webkitPreservesPitch?: boolean };
    setRate(a, 0.75);
    expect(a.playbackRate).toBe(0.75);
    expect(a.preservesPitch).toBe(true);
    expect(a.webkitPreservesPitch).toBe(true);
  });
});
