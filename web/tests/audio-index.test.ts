import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { parseManifest, shortVoiceName, voiceIndexes, voiceIndexSummary, writeVoiceIndexes } from "@/lib/audio-index";

const P = "bn-BD-PradeepNeural";
const manifest = parseManifest({ voice: "bn-BD-NabanitaNeural", items: { a: "a.mp3" }, voices: { [P]: { items: { a: "pa.mp3", b: "pb.mp3" } }, empty: { items: {} }, junk: null } });

describe("audio index split", () => {
  it("makes one hashed index per non-empty extra voice and keeps the default voice inline", () => {
    expect(shortVoiceName(P)).toBe("pradeep");
    const idx = voiceIndexes(manifest);
    expect(idx).toHaveLength(1);
    expect(idx[0]).toMatchObject({ azure: P, name: "pradeep", count: 2 });
    expect(idx[0].url).toMatch(/^\/audio-index\/pradeep\.[0-9a-f]{10}\.json$/);
    expect(JSON.parse(idx[0].json)).toEqual({ voice: P, items: { a: "pa.mp3", b: "pb.mp3" } });
    expect(voiceIndexSummary(idx)).toEqual({ pradeep: { url: idx[0].url, count: 2 } });
    // the url changes with the content
    const other = voiceIndexes(parseManifest({ voices: { [P]: { items: { a: "x.mp3" } } } }));
    expect(other[0].url).not.toBe(idx[0].url);
  });

  it("writes the files under public/audio-index and is idempotent", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "bl-idx-"));
    const idx = voiceIndexes(manifest);
    writeVoiceIndexes(idx, dir);
    writeVoiceIndexes(idx, dir);
    const file = path.join(dir, idx[0].url.slice(1));
    expect(fs.readFileSync(file, "utf8")).toBe(idx[0].json);
    fs.rmSync(dir, { recursive: true });
  });
});
