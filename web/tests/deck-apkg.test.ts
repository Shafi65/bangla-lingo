import fs from "node:fs";
import path from "node:path";
import JSZip from "jszip";
import initSqlJs from "sql.js";
import { describe, expect, it } from "vitest";
import { buildDeck, DECK_FONTS, planNotes, type DeckWord } from "@/lib/deck/apkg";

const WORDS: DeckWord[] = [
  { id: "w-dhonnobad", bn: "ধন্যবাদ", tr: "dhonnobad", en: "thank you", unitTitle: "Hello & goodbye", audio: "a.mp3" },
  { id: "w-pani", bn: "পানি", tr: "pani", en: "water", unitTitle: "Food & drink", audio: "b.mp3" },
  { id: "w-bhalo", bn: "ভালো", tr: "bhalo", en: "good, well <fine>", unitTitle: "How are you?" }, // no clip
  { id: "w-pani", bn: "পানি", tr: "pani", en: "water", unitTitle: "Food & drink", audio: "b.mp3" }, // duplicate
];

describe("planNotes", () => {
  it("makes one note per word with a stable id, escaping HTML and tagging the unit", () => {
    const notes = planNotes(WORDS, { withAudio: true });
    expect(notes).toHaveLength(3);
    expect(notes[0]).toMatchObject({ noteId: "banglalingo:w-dhonnobad", fields: ["ধন্যবাদ", "dhonnobad", "thank you", "[sound:a.mp3]", "Hello &amp; goodbye"], tags: ["BanglaLingo::Hello_goodbye"], audio: "a.mp3" });
    expect(notes[2].fields[2]).toBe("good, well &lt;fine&gt;");
    expect(notes[2].audio).toBeUndefined();
    expect(notes[2].tags).toEqual(["BanglaLingo::How_are_you"]);
  });
  it("leaves sound out when audio is off", () => {
    expect(planNotes(WORDS, { withAudio: false }).every((n) => !n.audio && n.fields[3] === "")).toBe(true);
  });
});

describe("buildDeck", () => {
  const fontFile = path.join(process.cwd(), "node_modules/@fontsource/noto-sans-bengali/files/noto-sans-bengali-bengali-400-normal.woff");
  const fetchFile = async (name: string, kind: "audio" | "font") => {
    if (kind === "font") return new Uint8Array(fs.readFileSync(fontFile));
    if (name === "a.mp3") return new Uint8Array([1, 2, 3]);
    return undefined; // b.mp3 "fails" (e.g. offline)
  };

  it("writes a valid .apkg: notes, two cards each, fonts and the clips it could fetch", async () => {
    const progress: number[] = [];
    const { bytes, notes, clips } = await buildDeck("BanglaLingo: my words", WORDS, { withAudio: true, fetchFile, onProgress: (d) => progress.push(d) });
    expect(notes).toBe(3);
    expect(clips).toBe(1);
    expect(progress.at(-1)).toBe(DECK_FONTS.length + 2);

    const zip = await JSZip.loadAsync(bytes);
    const media = JSON.parse(await zip.file("media")!.async("string")) as Record<string, string>;
    expect(Object.values(media).sort()).toEqual([...DECK_FONTS, "a.mp3"].sort());

    const SQL = await initSqlJs();
    const db = new SQL.Database(await zip.file("collection.anki2")!.async("uint8array"));
    const flds = db.exec("select flds from notes order by id")[0].values.map((r) => String(r[0]).split("\x1f"));
    expect(flds.map((f) => f[0])).toEqual(["ধন্যবাদ", "পানি", "ভালো"]);
    expect(flds[0][3]).toBe("[sound:a.mp3]");
    expect(flds[1][3]).toBe(""); // b.mp3 could not be fetched, so no dangling [sound:] tag
    expect(db.exec("select count(*) from cards")[0].values[0][0]).toBe(6);
    const models = JSON.parse(String(db.exec("select models from col")[0].values[0][0])) as Record<string, { name: string; css: string; tmpls: { name: string }[] }>;
    const model = Object.values(models).find((m) => m.name === "BanglaLingo word")!;
    expect(model.tmpls.map((t) => t.name)).toEqual(["Bengali → English", "English → Bengali"]);
    expect(model.css).toContain("_NotoSansBengali-400.woff");
    db.close();
  });

  it("keeps the same note ids across exports, so re-importing updates instead of duplicating", async () => {
    const guids = async () => {
      const { bytes } = await buildDeck("d", WORDS, { withAudio: false, fetchFile: async () => undefined });
      const zip = await JSZip.loadAsync(bytes);
      const SQL = await initSqlJs();
      const db = new SQL.Database(await zip.file("collection.anki2")!.async("uint8array"));
      const g = db.exec("select guid from notes order by guid")[0].values.flat();
      db.close();
      return g;
    };
    expect(await guids()).toEqual(await guids());
  });
});
