// Pure: maps the recorded-audio manifest onto course units so audio can be downloaded per unit.
//
// A clip belongs to a unit when its text (the manifest key, NFC + trimmed, as in
// content/scripts/gen-audio.mjs) appears anywhere in one of that unit's lessons. Clips that no
// lesson uses (guide, dictionary, app strings) go into the "other" pack. "All" is every clip.

export interface UnitTexts {
  id: string;
  title: string;
  /** Every string that can be spoken in the unit's lessons (see collectStrings). */
  texts: Iterable<string>;
  /** The lines in `texts` that a male-cast speaker says (see collectSpeakerLines): their male clip is always downloaded. */
  speakerTexts?: Iterable<string>;
}

export interface AudioPack {
  id: string;
  title: string;
  /** Indices into AudioPackData.files / sizes: the default voice's clips plus male clips of speaker lines. */
  idx: number[];
  bytes: number;
  /** Further male-voice clips of the pack's texts, downloaded too when Settings → Voice is Male or Mix. */
  male: number[];
  maleBytes: number;
}

export interface AudioPackData {
  /** Unique clip file names (every voice), sorted. */
  files: string[];
  /** Byte size per file, parallel to `files`. */
  sizes: number[];
  packs: AudioPack[];
  /** Everything in the packs' `idx` lists plus unused clips: what "All audio" is with the female voice. */
  baseIdx: number[];
  /** Every other male clip: added to "All audio" for Male or Mix. */
  maleIdx: number[];
  /** Bytes of baseIdx. */
  totalBytes: number;
  /** Bytes of maleIdx. */
  maleBytes: number;
}

export const OTHER_PACK_ID = "other";
export const normalizeKey = (s: string) => s.normalize("NFC").trim();

/** Deep-collects string values (and space-joined string arrays, e.g. word-bank answers). */
export function collectStrings(value: unknown, out: Set<string> = new Set()): Set<string> {
  if (typeof value === "string") {
    out.add(value);
  } else if (Array.isArray(value)) {
    if (value.length > 1 && value.every((v) => typeof v === "string")) out.add(value.join(" "));
    for (const v of value) collectStrings(v, out);
  } else if (value && typeof value === "object") {
    for (const v of Object.values(value)) collectStrings(v, out);
  }
  return out;
}

/** Deep-collects the `bn` of every line that has a `speaker` for which `isMale(speaker)` holds (dialogue, reading, story lines). */
export function collectSpeakerLines(value: unknown, isMale: (speaker: string) => boolean, out: Set<string> = new Set()): Set<string> {
  if (Array.isArray(value)) {
    for (const v of value) collectSpeakerLines(v, isMale, out);
  } else if (value && typeof value === "object") {
    const o = value as Record<string, unknown>;
    if (typeof o.bn === "string" && typeof o.speaker === "string" && isMale(o.speaker)) out.add(o.bn);
    for (const v of Object.values(o)) collectSpeakerLines(v, isMale, out);
  }
  return out;
}

/**
 * `items` is the default voice's text -> file map. `male` (optional) is the male voice's map plus the
 * male-cast story lines that belong to no unit.
 */
export function buildAudioPacks(
  units: readonly UnitTexts[],
  items: Readonly<Record<string, string>>,
  sizeOf: (file: string) => number,
  male: { items: Readonly<Record<string, string>>; otherSpeakerTexts?: Iterable<string> } = { items: {} },
): AudioPackData {
  const files = [...new Set([...Object.values(items), ...Object.values(male.items)])].sort();
  const index = new Map(files.map((f, i) => [f, i]));
  const sizes = files.map((f) => Math.max(0, sizeOf(f) || 0));

  const keyed = new Map<string, number>();
  for (const [key, file] of Object.entries(items)) keyed.set(normalizeKey(key), index.get(file)!);
  const keyedMale = new Map<string, number>();
  for (const [key, file] of Object.entries(male.items)) keyedMale.set(normalizeKey(key), index.get(file)!);

  const used = new Set<number>();
  const packs: AudioPack[] = [];
  const bytesOf = (list: number[]) => list.reduce((n, i) => n + sizes[i], 0);
  const make = (id: string, title: string, idx: Iterable<number>, maleIdx: Iterable<number>): AudioPack | null => {
    const list = [...new Set(idx)].sort((a, b) => a - b);
    const extra = [...new Set(maleIdx)].filter((i) => !list.includes(i)).sort((a, b) => a - b);
    if (list.length === 0 && extra.length === 0) return null;
    return { id, title, idx: list, bytes: bytesOf(list), male: extra, maleBytes: bytesOf(extra) };
  };
  const lookup = (map: Map<string, number>, texts: Iterable<string>) => {
    const out: number[] = [];
    for (const t of texts) {
      const i = map.get(normalizeKey(t));
      if (i !== undefined) out.push(i);
    }
    return out;
  };

  for (const u of units) {
    const texts = [...u.texts];
    const pack = make(
      u.id,
      u.title,
      [...lookup(keyed, texts), ...lookup(keyedMale, u.speakerTexts ?? [])],
      lookup(keyedMale, texts),
    );
    if (pack) {
      packs.push(pack);
      [...pack.idx, ...pack.male].forEach((i) => used.add(i));
    }
  }
  const unusedDefault = [...new Set(keyed.values())].filter((i) => !used.has(i));
  const unusedMale = [...new Set(keyedMale.values())].filter((i) => !used.has(i));
  const storySpeaker = new Set(lookup(keyedMale, male.otherSpeakerTexts ?? []));
  const other = make(
    OTHER_PACK_ID,
    "Guide, dictionary and extras",
    [...unusedDefault, ...unusedMale.filter((i) => storySpeaker.has(i))],
    unusedMale,
  );
  if (other) packs.push(other);

  const base = new Set(packs.flatMap((p) => p.idx));
  const baseIdx = [...base].sort((a, b) => a - b);
  const maleIdx = [...new Set(packs.flatMap((p) => p.male))].filter((i) => !base.has(i)).sort((a, b) => a - b);
  return { files, sizes, packs, baseIdx, maleIdx, totalBytes: bytesOf(baseIdx), maleBytes: bytesOf(maleIdx) };
}

/** "28.4 MB", "640 KB", "0 B". */
export function formatBytes(n: number): string {
  if (!Number.isFinite(n) || n <= 0) return "0 B";
  if (n < 1024) return `${Math.round(n)} B`;
  if (n < 1024 * 1024) return `${Math.max(1, Math.round(n / 1024))} KB`;
  const mb = n / (1024 * 1024);
  return `${mb < 10 ? mb.toFixed(1) : Math.round(mb)} MB`;
}

/** How much of `idx` is already in `cached` (a set of file names). */
export function packProgress(data: Pick<AudioPackData, "files" | "sizes">, idx: readonly number[], cached: ReadonlySet<string>) {
  let have = 0;
  let haveBytes = 0;
  for (const i of idx) {
    if (cached.has(data.files[i])) {
      have++;
      haveBytes += data.sizes[i];
    }
  }
  return { have, total: idx.length, haveBytes, complete: have === idx.length && idx.length > 0 };
}
