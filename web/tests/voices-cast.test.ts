import { spawnSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import * as genAudio from "../../content/scripts/gen-audio.mjs";

// Plain ESM script: loosely typed here.
type Cast = { default: string; speakers: Map<string, string>; unassigned: Set<string> };
const g = genAudio as unknown as {
  loadCast: (file?: string) => Cast;
  castVoiceName: (c: Cast, s?: string) => string;
  castKnows: (c: Cast, s: string) => boolean;
  clipFile: (key: string, track?: { name: string; azure: string }) => string;
  TRACKS: Record<string, { name: string; azure: string }>;
  auditionSentences: (strings: string[], n?: number) => string[];
};

const CONTENT = path.join(process.cwd(), "..", "content");
const SCRIPT = path.join(CONTENT, "scripts", "gen-audio.mjs");
const sha1 = (s: string) => crypto.createHash("sha1").update(s, "utf8").digest("hex");

/** Every `speaker` label in the course content (lessons, plans, stories, placement). */
function contentSpeakers(): Set<string> {
  const out = new Set<string>();
  const walk = (o: unknown) => {
    if (Array.isArray(o)) o.forEach(walk);
    else if (o && typeof o === "object") {
      const r = o as Record<string, unknown>;
      if (typeof r.speaker === "string") out.add(r.speaker);
      Object.values(r).forEach(walk);
    }
  };
  const dir = (d: string) => {
    for (const e of fs.existsSync(d) ? fs.readdirSync(d, { withFileTypes: true }) : []) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) dir(p);
      else if (e.name.endsWith(".json")) walk(JSON.parse(fs.readFileSync(p, "utf8")));
    }
  };
  for (const d of ["units", "plans", "stories", "placement"]) dir(path.join(CONTENT, d));
  return out;
}

describe("cast.json", () => {
  const cast = g.loadCast();

  it("passes the generator's checks", () => {
    expect(cast.default).toBe("nabanita");
    expect([...cast.speakers.values()].every((v) => v in g.TRACKS)).toBe(true);
  });

  it("covers every speaker label in the content: mapped, or listed as unassigned", () => {
    const labels = [...contentSpeakers()];
    expect(labels.length).toBeGreaterThan(10);
    expect(labels.filter((l) => !g.castKnows(cast, l))).toEqual([]);
  });

  it("maps the family and the shopkeepers by gender", () => {
    for (const m of ["Rafi", "Abbu", "Mama", "Shopkeeper", "Driver", "Rickshaw puller"]) expect(g.castVoiceName(cast, m)).toBe("pradeep");
    for (const f of ["Nadia", "Ammu", "Nani", "Mami", "Emma", "Mina", "Mum", "Auntie"]) expect(g.castVoiceName(cast, f)).toBe("nabanita");
  });

  it("gives unknown, unassigned and missing speakers the default voice; matching ignores case and (notes)", () => {
    expect(g.castVoiceName(cast, "Somebody New")).toBe("nabanita");
    expect(g.castVoiceName(cast, "Doctor")).toBe("nabanita");
    expect(g.castVoiceName(cast, undefined)).toBe("nabanita");
    expect(g.castVoiceName(cast, "  rafi ")).toBe("pradeep");
    expect(g.castVoiceName(cast, "Abbu (Dad)")).toBe("pradeep");
  });

  it("is read the same way by the app", async () => {
    vi.resetModules();
    vi.stubEnv("BL_AUDIO_CAST", JSON.stringify({ default: "nabanita", speakers: JSON.parse(fs.readFileSync(path.join(CONTENT, "audio", "cast.json"), "utf8")).speakers }));
    const app = await import("../src/lib/speech");
    const probes = [...contentSpeakers(), "Abbu (Dad)", " rafi ", "Nobody", ""];
    for (const p of probes) expect(app.castVoice(p || undefined)).toBe(g.castVoiceName(cast, p || undefined));
    vi.unstubAllEnvs();
  });
});

describe("clip files", () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(CONTENT, "audio", "manifest.json"), "utf8"));
  it("keep their old names for the default voice (existing clips still match)", () => {
    const plain = Object.entries(manifest.items as Record<string, string>).filter(([k]) => !k.startsWith("letter:")).slice(0, 200);
    expect(plain.length).toBeGreaterThan(0);
    for (const [k, f] of plain) expect(g.clipFile(k)).toBe(f);
  });
  it("differ per voice, so two voices never share a file", () => {
    expect(g.clipFile("আমি", g.TRACKS.pradeep)).toBe(`${sha1("bn-BD-PradeepNeural\nআমি")}.mp3`);
    expect(g.clipFile("আমি", g.TRACKS.pradeep)).not.toBe(g.clipFile("আমি"));
  });
});

describe("voice audition", () => {
  it("picks five different sentences, deterministically", () => {
    const pool = Array.from({ length: 40 }, (_, i) => `এক দুই তিন চার ${i}`);
    const a = g.auditionSentences(pool);
    expect(a).toHaveLength(5);
    expect(new Set(a).size).toBe(5);
    expect(g.auditionSentences(pool)).toEqual(a);
  });
});

describe("gen-audio, offline (GEN_AUDIO_FAKE: no Azure)", () => {
  const tmp: string[] = [];
  afterEach(() => {
    for (const t of tmp.splice(0)) fs.rmSync(t, { recursive: true, force: true });
  });

  function setup() {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "bl-audio-"));
    tmp.push(dir);
    const manifest = path.join(dir, "manifest.json");
    const clips = path.join(dir, "clips");
    fs.mkdirSync(clips);
    const env = { ...process.env, GEN_AUDIO_FAKE: "1", GEN_AUDIO_DIR: clips, GEN_AUDIO_MANIFEST: manifest, AZURE_VOICE: "" };
    const run = (...args: string[]) => {
      const r = spawnSync(process.execPath, [SCRIPT, ...args], { env, encoding: "utf8", timeout: 120_000 });
      expect(r.status, r.stdout + r.stderr).toBe(0);
      return r.stdout;
    };
    const read = () => JSON.parse(fs.readFileSync(manifest, "utf8"));
    return { clips, manifest, run, read };
  }

  it("makes the default clips plus only the male speakers' lines; a later full Pradeep run adds the rest", () => {
    const t = setup();
    t.run();
    let m = t.read();
    const P = "bn-BD-PradeepNeural";
    expect(m.voice).toBe("bn-BD-NabanitaNeural");
    expect(Object.keys(m.items).length).toBeGreaterThan(5000);
    const speakerClips = Object.keys(m.voices[P].items).length;
    expect(speakerClips).toBeGreaterThan(50);
    expect(speakerClips).toBeLessThan(400);
    t.run("--voice", "pradeep");
    m = t.read();
    expect(Object.keys(m.voices[P].items).length).toBeGreaterThan(5000);
    expect(Object.keys(m.voices[P].items).some((k) => k.startsWith("letter:"))).toBe(false);
    // every manifest entry has its file, and the default voice kept the old file names
    for (const f of [...Object.values(m.items), ...Object.values(m.voices[P].items)] as string[]) expect(fs.existsSync(path.join(t.clips, f))).toBe(true);
    const [k0, f0] = Object.entries(m.items).find(([k]) => !k.startsWith("letter:")) as [string, string];
    expect(f0).toBe(`${sha1(k0)}.mp3`);
  });

  it("never removes the other voice's clips, even stale ones, and leaves a voice it was not asked for untouched", () => {
    const t = setup();
    t.run("--voice", "all");
    const P = "bn-BD-PradeepNeural";
    // plant stale entries (text no longer in the course) for both voices, with files
    const m = t.read();
    const staleN = `${sha1("অমুকতমুকখানা")}.mp3`;
    const staleP = `${sha1(`${P}\nঅমুকতমুকখানা`)}.mp3`;
    m.items["অমুকতমুকখানা"] = staleN;
    m.voices[P].items["অমুকতমুকখানা"] = staleP;
    fs.writeFileSync(path.join(t.clips, staleN), "x");
    fs.writeFileSync(path.join(t.clips, staleP), "x");
    fs.writeFileSync(t.manifest, JSON.stringify(m));

    t.run("--voice", "nabanita"); // cleans nabanita only
    let after = t.read();
    expect(after.items["অমুকতমুকখানা"]).toBeUndefined();
    expect(after.voices[P].items["অমুকতমুকখানা"]).toBe(staleP);
    expect(fs.existsSync(path.join(t.clips, staleP))).toBe(true);
    expect(fs.existsSync(path.join(t.clips, staleN))).toBe(false);

    t.run("--voice", "pradeep"); // cleans pradeep only
    after = t.read();
    expect(after.voices[P].items["অমুকতমুকখানা"]).toBeUndefined();
    expect(fs.existsSync(path.join(t.clips, staleP))).toBe(false);
    expect(Object.keys(after.items).length).toBe(Object.keys(m.items).length - 1); // default voice intact

    // a default run never trims the full Pradeep set down to the speaker lines
    const full = Object.keys(after.voices[P].items).length;
    t.run();
    expect(Object.keys(t.read().voices[P].items).length).toBe(full);
  });

  it("--dry reports missing counts per voice", () => {
    const t = setup();
    const out = t.run("--dry", "--voice", "all");
    expect(out).toMatch(/Nabanita \(female\):[\s\S]*missing, whole set: \d+/);
    expect(out).toMatch(/Pradeep \(male\):[\s\S]*missing, whole set: \d+/);
    expect(fs.existsSync(t.manifest)).toBe(false); // dry run writes nothing
  });

  it("an old manifest (no `voices`) is read as the default voice only", () => {
    const t = setup();
    fs.writeFileSync(t.manifest, JSON.stringify({ voice: "bn-BD-NabanitaNeural", items: {} }));
    const out = t.run("--dry");
    expect(out).toMatch(/Pradeep \(male\):\s+clips: 0 in manifest/);
  });
});
