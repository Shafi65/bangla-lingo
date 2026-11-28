// Build a flashcard deck in the open .apkg format from the learner's words, in the browser (or Node,
// in tests). Uses the anki-apkg-export library (MIT; sql.js + jszip), loaded only when an export starts.
import type { ModelDefinition } from "anki-apkg-export";
export interface DeckWord {
  id: string;
  bn: string;
  tr: string;
  en: string;
  unitTitle: string;
  /** Recorded clip file name (in /audio/), if the word has one. */
  audio?: string;
}

/** Fonts shipped inside the deck: flashcard apps show cards in system fonts, which may lack Bengali. */
export const DECK_FONTS = ["_NotoSansBengali-400.woff", "_NotoSansBengali-700.woff"] as const;

/** Fixed ids so a second export updates the same deck and note type instead of adding copies. */
export const DECK_ID = 1_732_000_000_001;
export const MODEL_ID = 1_732_000_000_002;

const CSS = `
/* Noto Sans Bengali, SIL Open Font License 1.1 (https://openfontlicense.org). */
@font-face { font-family: "BL Bengali"; src: url("_NotoSansBengali-400.woff"); font-weight: 400; }
@font-face { font-family: "BL Bengali"; src: url("_NotoSansBengali-700.woff"); font-weight: 700; }
.card { font-family: system-ui, sans-serif; font-size: 22px; text-align: center; color: #0d1614; background: #f4f8f6; }
.night_mode .card, .nightMode .card { color: #e9f2ee; background: #101816; }
.bn { font-family: "BL Bengali", "Noto Sans Bengali", sans-serif; font-size: 56px; font-weight: 700; line-height: 1.4; }
.tr { color: #006a4e; font-weight: 700; margin-top: 4px; }
.night_mode .tr, .nightMode .tr { color: #6fd3ad; }
.en { font-size: 26px; margin-top: 8px; }
.unit { color: #6b7a75; font-size: 14px; margin-top: 16px; }
`;

/** Two cards per word: recognise (Bengali + audio -> English) and produce (English -> Bengali). */
export const MODEL: ModelDefinition = {
  id: MODEL_ID,
  name: "BanglaLingo word",
  fields: ["Bengali", "Romanization", "English", "Audio", "Unit"],
  sortField: "Bengali",
  css: CSS,
  templates: [
    {
      name: "Bengali → English",
      requiredFields: ["Bengali"],
      questionFormat: '<div class="bn" lang="bn">{{Bengali}}</div>{{Audio}}',
      answerFormat:
        '{{FrontSide}}<hr id="answer"><div class="tr">{{Romanization}}</div><div class="en">{{English}}</div><div class="unit">{{Unit}}</div>',
    },
    {
      name: "English → Bengali",
      requiredFields: ["English"],
      questionFormat: '<div class="en">{{English}}</div>',
      answerFormat:
        '{{FrontSide}}<hr id="answer"><div class="bn" lang="bn">{{Bengali}}</div><div class="tr">{{Romanization}}</div>{{Audio}}<div class="unit">{{Unit}}</div>',
    },
  ],
};

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

/** Tag-safe unit name: deck tags can't contain spaces. */
const tagFor = (unitTitle: string) => `BanglaLingo::${unitTitle.replace(/[^\p{L}\p{N}]+/gu, "_").replace(/^_+|_+$/g, "") || "words"}`;

export interface NotePlan {
  noteId: string;
  fields: string[];
  tags: string[];
  /** Clip to attach (file name in the deck = file name in /audio/). */
  audio?: string;
}

/** The notes for a word list: one per word, letters excluded, duplicates (same id) dropped. */
export function planNotes(words: readonly DeckWord[], { withAudio }: { withAudio: boolean }): NotePlan[] {
  const seen = new Set<string>();
  const out: NotePlan[] = [];
  for (const w of words) {
    if (seen.has(w.id)) continue;
    seen.add(w.id);
    const audio = withAudio && w.audio ? w.audio : undefined;
    out.push({
      noteId: `banglalingo:${w.id}`,
      fields: [esc(w.bn), esc(w.tr), esc(w.en), audio ? `[sound:${audio}]` : "", esc(w.unitTitle)],
      tags: [tagFor(w.unitTitle)],
      ...(audio ? { audio } : {}),
    });
  }
  return out;
}

export interface ExportOptions {
  withAudio: boolean;
  /** Fetch a file's bytes: an audio clip name, or one of DECK_FONTS. Missing files are skipped. */
  fetchFile: (name: string, kind: "audio" | "font") => Promise<Uint8Array | undefined>;
  /** Where sql.js finds its WebAssembly file (browser), or undefined in Node. */
  locateFile?: (file: string) => string;
  /** Progress for the button label: files fetched so far out of the total. */
  onProgress?: (done: number, total: number) => void;
}

/** Fetch with limited parallelism, so a 300-word export doesn't fire 300 requests at once. */
async function mapLimit<T, R>(items: readonly T[], limit: number, fn: (t: T) => Promise<R>): Promise<R[]> {
  const out = new Array<R>(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (next < items.length) {
        const i = next++;
        out[i] = await fn(items[i]);
      }
    }),
  );
  return out;
}

/**
 * Build the .apkg bytes. Clips that can't be fetched (e.g. offline and not downloaded) are left
 * out, and those notes simply have no sound; the export never fails because of one missing file.
 */
export async function buildDeck(deckName: string, words: readonly DeckWord[], opts: ExportOptions): Promise<{ bytes: Uint8Array; notes: number; clips: number }> {
  const { default: ApkgExport } = await import("anki-apkg-export");
  const notes = planNotes(words, { withAudio: opts.withAudio });
  const wanted = [...DECK_FONTS.map((f) => ({ name: f, kind: "font" as const })), ...notes.filter((n) => n.audio).map((n) => ({ name: n.audio!, kind: "audio" as const }))];
  let done = 0;
  opts.onProgress?.(0, wanted.length);
  const files = await mapLimit(wanted, 6, async (f) => {
    const data = await opts.fetchFile(f.name, f.kind).catch(() => undefined);
    opts.onProgress?.(++done, wanted.length);
    return { ...f, data };
  });
  const got = new Map(files.filter((f) => f.data).map((f) => [f.name, f.data!]));

  const deck = await ApkgExport.create(deckName, { deckId: DECK_ID, model: MODEL, ...(opts.locateFile ? { locateFile: opts.locateFile } : {}) });
  try {
    let clips = 0;
    for (const n of notes) {
      const hasClip = n.audio ? got.has(n.audio) : false;
      const fields = hasClip ? n.fields : [...n.fields.slice(0, 3), "", n.fields[4]];
      deck.addNote(fields, { noteId: n.noteId, tags: n.tags });
      if (hasClip) {
        deck.addMedia(n.audio!, got.get(n.audio!)!);
        clips++;
      }
    }
    for (const f of DECK_FONTS) if (got.has(f)) deck.addMedia(f, got.get(f)!);
    return { bytes: await deck.save(), notes: notes.length, clips };
  } finally {
    deck.close();
  }
}
