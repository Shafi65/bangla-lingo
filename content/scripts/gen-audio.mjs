#!/usr/bin/env node
// Pre-generate Bengali audio clips with the Azure Speech REST API.
//
//   npm run gen:audio            synthesize missing clips
//   npm run gen:audio -- --dry   only count strings and characters (no API calls)
//   npm run gen:audio -- --test  synthesize one sample clip to a temp file (checks key/region/voice)
//   npm run gen:audio:audition   synthesize candidate letter-name renderings to audio-audition/ (see below)
//   npm run gen:audio:audition -- ড় ঢ়   same, with extra letters; add --dry to only print the candidates
//   npm run gen:audio -- --voices-audition   5 sample sentences in both voices to audio-audition/voices/
//   npm run gen:audio -- --voice pradeep|nabanita|all   which voice's clips to make (see below)
//
// Env: AZURE_SPEECH_KEY, AZURE_SPEECH_REGION (required unless --dry).
//
// Two voices (Azure, Bangladeshi Bengali): nabanita (bn-BD-NabanitaNeural, female, the default voice) and
// pradeep (bn-BD-PradeepNeural, male). Their cast by speaker is content/audio/cast.json.
//   (no --voice)       nabanita: every string (as before) + pradeep: only the lines said by male-cast speakers
//   --voice nabanita   nabanita only
//   --voice pradeep    pradeep: every word and sentence (no letter names)
//   --voice all        both voices, every string
//
// Writes web/public/audio/<sha1>.mp3 and content/audio/manifest.json:
//   { "voice": "bn-BD-NabanitaNeural",
//     "items": { "<NFC text>": "<sha1(text)>.mp3" },                              <- the default voice, unchanged
//     "voices": { "bn-BD-PradeepNeural": { "items": { "<NFC text>": "<sha1(voice\ntext)>.mp3" } } } }
// "voices" is absent until a second voice has clips. Incremental: clips that already exist are skipped. If the
// default voice changes, its clips are regenerated. A clip is removed only when its text is no longer in the
// course; a run never touches the clips of a voice it was not asked for.
//
// Letter names: every letter and sign in content/script/letter-names.json also gets a clip under the
// key "letter:<glyph>", spoken as its name (ক → kɔ, ঙ → uŋɔ, ি → i-kar) rather than the bare sound.
// The app plays that key when it plays a letter by itself; a one-letter word keeps its plain key.
// How each name is spoken is a per-letter `strategy` (a–e, see the file's "strategies"), with a
// default per kind. A letter clip's file name hashes the key and what is spoken, so changing a
// strategy makes a new clip on the next run and the old one is removed as stale.
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { BENGALI, ROOT, lessonPath, loadAll, readJson, rel, writeJson } from "./lib.mjs";
import { FAMILY_FILE, familyAudioStrings } from "./validate-family.mjs";

// Load KEY=VALUE pairs from the repo-root .env (git-ignored) without overriding real env vars.
{
  const envFile = path.join(path.dirname(ROOT), ".env");
  if (fs.existsSync(envFile)) {
    for (const line of fs.readFileSync(envFile, "utf8").split(/\r?\n/)) {
      const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
      if (m && !(m[1] in process.env)) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
    }
  }
}

const DRY = process.argv.includes("--dry");
const TEST = process.argv.includes("--test");
const AUDITION = process.argv.includes("--audition");
const VOICES_AUDITION = process.argv.includes("--voices-audition");

/** The voices we make clips for. `nabanita` is the default voice: the manifest's top-level `items`. */
export const TRACKS = {
  nabanita: { name: "nabanita", azure: "bn-BD-NabanitaNeural", label: "Nabanita (female)" },
  pradeep: { name: "pradeep", azure: "bn-BD-PradeepNeural", label: "Pradeep (male)" },
};
export const DEFAULT_TRACK = TRACKS.nabanita;
const langOf = (azure) => azure.split("-").slice(0, 2).join("-") || "bn-BD";

/** `--voice X` or `--voice=X`; null when absent. Exits on an unknown value. */
function parseVoiceArg(argv = process.argv) {
  let v = null;
  for (const [i, a] of argv.entries()) {
    if (a === "--voice") v = argv[i + 1] ?? "";
    else if (a.startsWith("--voice=")) v = a.slice("--voice=".length);
  }
  if (v === null) return null;
  if (v !== "all" && !(v in TRACKS)) {
    console.error(`Unknown --voice "${v}". Use nabanita, pradeep or all.`);
    process.exit(1);
  }
  return v;
}
const VOICE_ARG = parseVoiceArg();
if (process.env.AZURE_VOICE && process.env.AZURE_VOICE !== DEFAULT_TRACK.azure) {
  console.error(`AZURE_VOICE is no longer used. Choose the voice with --voice nabanita|pradeep|all (see docs/AUDIO.md).`);
  process.exit(1);
}
const FORMAT = "audio-24khz-48kbitrate-mono-mp3";
const CONCURRENCY = 4;
const MAX_TRIES = 6;

// GEN_AUDIO_DIR / GEN_AUDIO_MANIFEST / GEN_AUDIO_FAKE are for the test suite only: they redirect the output and
// replace Azure with placeholder bytes, so the whole generate/merge/stale flow can be exercised offline.
const FAKE = process.env.GEN_AUDIO_FAKE === "1";
const AUDIO_DIR = process.env.GEN_AUDIO_DIR || path.join(ROOT, "..", "web", "public", "audio");
const MANIFEST = process.env.GEN_AUDIO_MANIFEST || path.join(ROOT, "audio", "manifest.json");
const CAST_FILE = path.join(ROOT, "audio", "cast.json");
const LETTER_NAMES = path.join(ROOT, "script", "letter-names.json");
const AUDITION_DIR = path.join(ROOT, "..", "audio-audition"); // git-ignored
const VOICES_AUDITION_DIR = path.join(AUDITION_DIR, "voices");
/** Letters the audition renders unless others are named on the command line. */
const AUDITION_LETTERS = ["ক", "থ", "ঙ", "ঞ", "শ", "ং", "ি", "অ"];

// Marks that can't be spoken on their own: synthesize a stand-in instead (tried in order).
// The clip is still stored under the original text, so the app finds it. Change a stand-in → delete its clip to regenerate.
const SPEAK_AS = {
  "ং": ["অং", "অনুস্বার"], // onushshar: the "ng" of অং (ong)
  "ঃ": ["আঃ", "বিসর্গ"], // bishorgo: the short breath of আঃ (ah!)
};

// Bengali strings the app speaks that are not lesson content.
// Keep in sync with the voice sample in web/src/components/SettingsPanel.tsx.
const APP_STRINGS = ["বাংলা"];

/** Same normalisation the app uses before looking a string up. */
export const audioKey = (s) => s.normalize("NFC").trim();
const sha1 = (s) => crypto.createHash("sha1").update(s, "utf8").digest("hex");

// ---------------------------------------------------------------------------
// Cast (content/audio/cast.json): which voice says which speaker's lines

/** Same matching as web/src/lib/speech.ts (castVoiceName): case-insensitive, trailing "(...)" ignored. */
export const speakerKey = (s) =>
  String(s ?? "").normalize("NFC").replace(/\s*\([^)]*\)\s*$/, "").trim().replace(/\s+/g, " ").toLowerCase();

/** Reads and checks the cast; a missing file means everyone gets the default voice. */
export function loadCast(file = CAST_FILE) {
  const empty = { default: DEFAULT_TRACK.name, speakers: new Map(), unassigned: new Set() };
  if (!fs.existsSync(file)) return empty;
  const doc = readJson(file);
  const problems = [];
  if (doc.default !== DEFAULT_TRACK.name) problems.push(`"default" must be "${DEFAULT_TRACK.name}"`);
  const speakers = new Map();
  for (const [label, voice] of Object.entries(doc.speakers ?? {})) {
    if (!(voice in TRACKS)) problems.push(`speakers.${label}: voice must be one of ${Object.keys(TRACKS).join(", ")}`);
    const k = speakerKey(label);
    if (!k) problems.push(`speakers: empty label`);
    if (speakers.has(k)) problems.push(`speakers.${label}: duplicate label`);
    speakers.set(k, voice);
  }
  const unassigned = new Set();
  for (const label of Object.keys(doc.unassigned ?? {})) {
    const k = speakerKey(label);
    if (speakers.has(k)) problems.push(`unassigned.${label}: also listed under speakers`);
    unassigned.add(k);
  }
  if (problems.length) throw new Error(`${rel(file)}:\n  ${problems.join("\n  ")}`);
  return { default: doc.default, speakers, unassigned };
}

/** Voice name ("nabanita" | "pradeep") for a speaker label; unknown or missing labels get the default. */
export const castVoiceName = (cast, speaker) => (speaker ? cast.speakers.get(speakerKey(speaker)) : undefined) ?? cast.default;
/** True when a label is mapped, or deliberately left unassigned. */
export const castKnows = (cast, speaker) => cast.speakers.has(speakerKey(speaker)) || cast.unassigned.has(speakerKey(speaker));

const CAST = loadCast();

// ---------------------------------------------------------------------------
// Letter names (content/script/letter-names.json)

/** Manifest key of a letter's name clip; the app builds the same key (web/src/lib/letterNames.ts). */
export const LETTER_PREFIX = "letter:";
const STRATEGIES = ["a", "b", "c", "d", "e"];
const KINDS = ["vowel", "consonant", "sign", "mark"];

/** Reads and checks the table; returns { defaults, letters: Map<glyph, entry> }. Missing file → no letters. */
export function loadLetterNames(file = LETTER_NAMES) {
  if (!fs.existsSync(file)) return { defaults: {}, letters: new Map() };
  const doc = readJson(file);
  const problems = [];
  const defaults = doc.defaults ?? {};
  for (const k of KINDS) if (!STRATEGIES.includes(defaults[k])) problems.push(`defaults.${k} must be one of ${STRATEGIES.join(", ")}`);
  const letters = new Map();
  for (const [i, e] of (Array.isArray(doc.letters) ? doc.letters : []).entries()) {
    const where = `letters[${i}]${e?.glyph ? ` (${e.glyph})` : ""}`;
    if (typeof e?.glyph !== "string" || !BENGALI.test(e.glyph)) { problems.push(`${where}: glyph must be Bengali`); continue; }
    const glyph = audioKey(e.glyph);
    if (glyph !== e.glyph) problems.push(`${where}: glyph must be NFC and trimmed`);
    if (letters.has(glyph)) problems.push(`${where}: duplicate glyph`);
    if (!KINDS.includes(e.kind)) problems.push(`${where}: kind must be one of ${KINDS.join(", ")}`);
    if (typeof e.tr !== "string" || !e.tr) problems.push(`${where}: tr is required`);
    if (e.strategy !== undefined && !STRATEGIES.includes(e.strategy)) problems.push(`${where}: strategy must be one of ${STRATEGIES.join(", ")}`);
    if ((e.kind === "sign" || e.kind === "mark") && typeof e.name !== "string") problems.push(`${where}: signs and marks need a name`);
    letters.set(glyph, { ...e, glyph });
  }
  if (problems.length) throw new Error(`${rel(file)}:\n  ${problems.join("\n  ")}`);
  return { defaults, letters };
}

/**
 * What each strategy would send to Azure for one letter: { text } or { ssml } (inner SSML), or
 * nothing when the strategy doesn't apply (c for a vowel letter, e without an IPA).
 */
export function letterCandidates(e) {
  const t = e.texts ?? {};
  const out = { a: { text: e.glyph } };
  const b = t.b ?? (e.kind === "consonant" ? `${e.glyph}অ` : e.kind === "vowel" ? e.glyph : undefined);
  if (b) out.b = { text: b };
  const c = t.c ?? (e.kind === "consonant" ? `${e.glyph}ো` : undefined);
  if (c) out.c = { text: c };
  out.d = { text: e.say ?? e.name ?? e.traditional?.bn ?? b ?? e.glyph };
  if (e.ipa) out.e = { ssml: `<phoneme alphabet="ipa" ph="${xmlEscape(e.ipa)}">${xmlEscape(e.glyph)}</phoneme>` };
  return out;
}

export const letterStrategy = (e, defaults) => e.strategy ?? defaults[e.kind] ?? "b";

/** Speech for a letter clip: its strategy first, then d, b, a as fallbacks (deduplicated). */
export function letterSpeech(e, defaults) {
  const cand = letterCandidates(e);
  const seen = new Set();
  const out = [];
  for (const k of [letterStrategy(e, defaults), "d", "b", "a"]) {
    const item = cand[k];
    const id = item && JSON.stringify(item);
    if (item && !seen.has(id)) { seen.add(id); out.push(item); }
  }
  return out;
}

const LETTERS = loadLetterNames();
/**
 * Clip file for a manifest key and voice. The default voice keeps its original name sha1(key), so existing
 * clips stay valid; any other voice hashes its Azure name in too. Letter clips also hash what is spoken, so a
 * new strategy makes a new clip.
 */
export const clipFile = (key, track = DEFAULT_TRACK) => {
  const e = key.startsWith(LETTER_PREFIX) && LETTERS.letters.get(key.slice(LETTER_PREFIX.length));
  const base = e ? `${key}\n${JSON.stringify(letterSpeech(e, LETTERS.defaults)[0])}` : key;
  return `${sha1(track === DEFAULT_TRACK ? base : `${track.azure}\n${base}`)}.mp3`;
};
/** What to synthesize for a key, in order of preference. */
const speechFor = (key) => {
  const e = key.startsWith(LETTER_PREFIX) && LETTERS.letters.get(key.slice(LETTER_PREFIX.length));
  if (e) return letterSpeech(e, LETTERS.defaults);
  return (SPEAK_AS[key] ?? [key]).map((text) => ({ text }));
};
const speechChars = (key) => [...(speechFor(key)[0].text ?? key)].length;

function collect() {
  const ctx = loadAll();
  const set = new Set();
  /** Lines said by a speaker: voice name -> Set of texts; and every speaker label seen. */
  const speakerLines = new Map(Object.keys(TRACKS).map((v) => [v, new Set()]));
  const speakers = new Set();
  /** text -> { tr, en } of the first line seen (for the voice audition page). */
  const meta = new Map();
  /** Sentences known to be right (never answer options, which can be deliberately wrong): the audition draws from these. */
  const good = new Set();
  const add = (s) => {
    if (typeof s !== "string") return;
    const k = audioKey(s);
    if (k && BENGALI.test(k)) set.add(k);
  };
  let trusted = false;
  const addText = (t) => {
    if (!t) return;
    add(t.bn);
    const k = typeof t.bn === "string" ? audioKey(t.bn) : "";
    if (k && trusted) good.add(k);
    if (k && !meta.has(k) && t.en) meta.set(k, { tr: t.tr, en: t.en });
  };
  // A dialogue, reading or story line: its speaker decides the voice.
  const addLine = (l) => {
    trusted = true;
    addText(l);
    trusted = false;
    if (!l || typeof l.bn !== "string" || !l.speaker) return;
    speakers.add(l.speaker);
    const k = audioKey(l.bn);
    if (k && BENGALI.test(k)) speakerLines.get(castVoiceName(CAST, l.speaker))?.add(k);
  };

  for (const s of APP_STRINGS) add(s);
  for (const e of ctx.lexicon.values()) add(e.bn);
  // assumed-known entries (content/assumed/*.json) are shown and spoken in lessons that assume them
  for (const set of ctx.assumed.values()) for (const e of set.entries) add(e.bn);
  for (const plan of ctx.plans.values()) {
    for (const l of plan.lessons ?? []) {
      trusted = true;
      for (const s of l.sentences ?? []) addText(s);
      trusted = false;
      for (const ln of l.dialogue?.lines ?? []) addLine(ln); // intermediate plans: the reading dialogue
      for (const q of l.dialogue?.questions ?? []) { addText(q.questionBn); for (const o of q.options ?? []) add(o); }
    }
  }
  // Formality trainer (content/formality/scenarios.json): only the correct options (indexes in `answer`), and prompts
  // with ___ filled by each correct answer (like fill_blank's complete `sentence` in lessons). Wrong options get no
  // audio: a confident native voice saying a wrong sentence would reinforce the error.
  const formalityFile = path.join(ROOT, "formality", "scenarios.json");
  if (fs.existsSync(formalityFile)) {
    for (const sc of readJson(formalityFile).scenarios ?? []) {
      for (const i of sc.answer ?? []) addText(sc.options?.[i]);
      const bn = sc.prompt?.bn;
      if (typeof bn !== "string") continue;
      if (!bn.includes("___")) { add(bn); continue; }
      for (const i of sc.answer ?? []) {
        const a = sc.options?.[i]?.bn;
        if (a) add(bn.replace("___", a));
      }
    }
  }
  // Graded stories (content/stories/*.json): every line's Bengali only. Titles, questions and options are not voiced
  // (wrong options would be a confident voice saying a wrong answer).
  const storyDir = path.join(ROOT, "stories");
  for (const f of fs.existsSync(storyDir) ? fs.readdirSync(storyDir).filter((x) => x.endsWith(".json")).sort() : []) {
    let story;
    try { story = readJson(path.join(storyDir, f)); } catch { console.warn(`skip stories/${f}: invalid JSON`); continue; }
    for (const l of Array.isArray(story?.lines) ? story.lines : []) addLine(l);
  }
  // My family (content/family/kin.json): kin terms, and the phrases /family composes from them (default and listed
  // address terms and pronouns, plus the bare phrase used when someone is called by name). See validate-family.mjs.
  if (fs.existsSync(FAMILY_FILE)) {
    try { for (const s of familyAudioStrings(readJson(FAMILY_FILE))) add(s); } catch { console.warn("skip family/kin.json: invalid JSON"); }
  }
  // Letter names: one "letter:<glyph>" key per letter and sign of the table.
  for (const glyph of LETTERS.letters.keys()) set.add(`${LETTER_PREFIX}${glyph}`);
  let lessons = 0;
  for (const u of ctx.course.units) {
    for (const id of u.lessons) {
      const file = lessonPath(u, id);
      if (!fs.existsSync(file)) continue;
      let lesson;
      try { lesson = readJson(file); } catch { console.warn(`skip ${rel(file)}: invalid JSON`); continue; }
      lessons++;
      for (const v of lesson.vocab ?? []) addText(v);
      for (const ex of lesson.exercises ?? []) {
        addText(ex.prompt);
        addText(ex.audio);
        addText(ex.sentence); // fill_blank: the complete sentence
        addText(ex.questionBn);
        for (const l of ex.lines ?? []) addLine(l); // reading: every line
        for (const p of ex.pairs ?? []) addText(p);
        for (const o of ex.options ?? []) add(o);
        for (const t of ex.tiles ?? []) add(t);
        for (const a of ex.answer && Array.isArray(ex.answer) ? ex.answer : []) add(a);
        for (const a of ex.accepted ?? []) add(a);
        add(ex.glyph);
      }
    }
  }
  return { strings: [...set].sort(), lessons, speakerLines, speakers, meta, good };
}

const xmlEscape = (s) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;");

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** `say` is a string, { text } or { ssml } (inner SSML, already escaped). */
async function synthesize(say, { key, region, voice = DEFAULT_TRACK.azure }) {
  if (FAKE) return Buffer.from(`fake ${voice} ${typeof say === "string" ? say : say.text ?? say.ssml}`);
  const lang = langOf(voice);
  const inner = typeof say === "string" ? xmlEscape(say) : say.ssml ?? xmlEscape(say.text);
  const ssml =
    `<speak version="1.0" xmlns="http://www.w3.org/2001/10/synthesis" xml:lang="${lang}">` +
    `<voice xml:lang="${lang}" name="${voice}">${inner}</voice></speak>`;
  const url = `https://${region}.tts.speech.microsoft.com/cognitiveservices/v1`;
  for (let attempt = 1; ; attempt++) {
    let res;
    try {
      res = await fetch(url, {
        method: "POST",
        headers: {
          "Ocp-Apim-Subscription-Key": key,
          "Content-Type": "application/ssml+xml",
          "X-Microsoft-OutputFormat": FORMAT,
          "User-Agent": "bangla-lingo-gen-audio",
        },
        body: ssml,
        signal: AbortSignal.timeout(30_000),
      });
    } catch (err) {
      if (attempt >= MAX_TRIES) throw err;
      await sleep(backoff(attempt));
      continue;
    }
    if (res.ok) {
      const buf = Buffer.from(await res.arrayBuffer());
      if (buf.length === 0) throw new Error("empty audio response");
      return buf;
    }
    const retryable = res.status === 429 || res.status >= 500;
    if (!retryable || attempt >= MAX_TRIES) {
      const body = await res.text().catch(() => "");
      const hint = res.status === 401 ? " (check AZURE_SPEECH_KEY / AZURE_SPEECH_REGION)" : "";
      throw new Error(`HTTP ${res.status}${hint} ${body.slice(0, 200)}`.trim());
    }
    const ra = Number(res.headers.get("retry-after"));
    await sleep(Number.isFinite(ra) && ra > 0 ? ra * 1000 : backoff(attempt));
  }
}
const backoff = (n) => Math.min(30_000, 1000 * 2 ** (n - 1)) + Math.floor(Math.random() * 500);

function readManifest() {
  try {
    const m = readJson(MANIFEST);
    const voices = {};
    for (const [id, v] of Object.entries(m.voices && typeof m.voices === "object" ? m.voices : {})) {
      if (v && typeof v.items === "object" && v.items) voices[id] = { items: v.items };
    }
    return { voice: m.voice ?? null, items: m.items && typeof m.items === "object" ? m.items : {}, voices };
  } catch {
    return { voice: null, items: {}, voices: {} };
  }
}

const sortItems = (items) => Object.fromEntries(Object.entries(items).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));

/** `voices` ({ azureName: items }) is left out of the file while no second voice has clips. */
function writeManifest(voice, items, voices = {}) {
  const sorted = sortItems(items);
  const extra = {};
  for (const [id, it] of Object.entries(voices)) if (Object.keys(it).length) extra[id] = { items: sortItems(it) };
  writeJson(MANIFEST, {
    voice: Object.keys(sorted).length ? voice : null,
    items: sorted,
    ...(Object.keys(extra).length ? { voices: extra } : {}),
  });
}

/** Which voices a run covers, and which strings each must have. `full` = every eligible string. */
function runPlan(arg) {
  if (arg === "all") return { nabanita: "full", pradeep: "full" };
  if (arg === "nabanita") return { nabanita: "full" };
  if (arg === "pradeep") return { pradeep: "full" };
  return { nabanita: "full", pradeep: "speakers" }; // default: as before, plus the male speakers' lines
}

/** Strings a voice can have clips for: Pradeep has no letter-name clips (words and sentences only). */
const eligible = (track, strings) => (track === DEFAULT_TRACK ? strings : strings.filter((s) => !s.startsWith(LETTER_PREFIX)));

async function main() {
  if (AUDITION) return audition();
  if (VOICES_AUDITION) return voicesAudition();
  const { strings, lessons, speakerLines, speakers } = collect();
  const prev = readManifest();
  const plan = runPlan(VOICE_ARG);
  const unknown = [...speakers].filter((l) => !castKnows(CAST, l)).sort();
  if (unknown.length) console.warn(`Speakers not in ${rel(CAST_FILE)} (they get the default voice): ${unknown.join(", ")}`);

  // Per voice: what exists, what this run must make, what is stale. Voices outside the plan are left as they are.
  const states = {};
  for (const track of Object.values(TRACKS)) {
    const mode = plan[track.name];
    const all = eligible(track, strings);
    // The default voice's clips are only reusable while the manifest says they are in that voice.
    const raw = track === DEFAULT_TRACK ? prev.items : (prev.voices[track.azure]?.items ?? {});
    const usable = track !== DEFAULT_TRACK || prev.voice === track.azure || Object.keys(prev.items).length === 0;
    const had = usable ? raw : {};
    const exists = (s) => usable && fs.existsSync(path.join(AUDIO_DIR, clipFile(s, track)));
    const needed = mode === "full" ? all : mode === "speakers" ? all.filter((s) => speakerLines.get(track.name)?.has(s)) : [];
    const todo = needed.filter((s) => !exists(s));
    const full = all.filter((s) => !exists(s));
    const keep = new Set(all);
    const stale = Object.keys(had).filter((k) => !keep.has(k));
    const chars = (list) => list.reduce((n, s) => n + speechChars(s), 0);
    states[track.name] = { track, mode, all, raw, had, exists, needed, todo, full, stale, chars };
  }

  const dflt = states.nabanita;
  console.log(`Voices this run: ${Object.values(states).filter((x) => x.mode).map((x) => `${x.track.label}${x.mode === "speakers" ? " [speaker lines only]" : ""}`).join(", ")}`);
  console.log(`Lessons scanned: ${lessons}`);
  console.log(`Bengali strings: ${strings.length} (${dflt.chars(strings)} characters)`);
  if (prev.voice && prev.voice !== DEFAULT_TRACK.azure) console.log(`  [default voice changed from ${prev.voice}: its clips are regenerated]`);
  for (const st of Object.values(states)) {
    const { track } = st;
    const lines = speakerLines.get(track.name)?.size ?? 0;
    console.log(`${track.label}:`);
    console.log(`  clips: ${Object.keys(st.had).length} in manifest; eligible strings: ${st.all.length} (${st.chars(st.all)} characters)`);
    console.log(`  missing, whole set: ${st.full.length} (${st.chars(st.full)} characters)`);
    if (track !== DEFAULT_TRACK) console.log(`  speaker lines in the course: ${lines}; missing: ${st.all.filter((s) => speakerLines.get(track.name)?.has(s) && !st.exists(s)).length}`);
    if (st.mode) console.log(`  to synthesize this run: ${st.todo.length} (${st.chars(st.todo)} characters)${st.mode === "speakers" ? " (speaker lines only)" : ""}`);
    else console.log(`  not part of this run (left untouched)`);
  }
  const letterKeys = strings.filter((s) => s.startsWith(LETTER_PREFIX));
  console.log(`Letter-name keys: ${letterKeys.length} (${letterKeys.filter((s) => dflt.todo.includes(s)).length} missing)`);
  if (DRY) {
    // Letter keys are listed compactly; other missing strings one per line (up to 20).
    const missingLetters = dflt.todo.filter((s) => s.startsWith(LETTER_PREFIX));
    const other = dflt.todo.filter((s) => !s.startsWith(LETTER_PREFIX));
    if (missingLetters.length) {
      console.log(`  missing letter keys: ${missingLetters.map((s) => s.slice(LETTER_PREFIX.length)).join(" ")}`);
    }
    if (other.length && other.length <= 20) for (const s of other) console.log(`  missing (${DEFAULT_TRACK.name}): ${s}`);
    else if (other.length) console.log(`  missing (${DEFAULT_TRACK.name}, other): ${other.length}`);
    for (const st of Object.values(states)) {
      const where = st.track.name;
      console.log(`Stale ${where} (would be removed): ${st.mode ? st.stale.length : `${st.stale.length} (not part of this run, kept)`}${st.mode && st.stale.length && st.stale.length <= 20 ? ` (${st.stale.join(" | ")})` : ""}`);
    }
    return;
  }

  const key = process.env.AZURE_SPEECH_KEY;
  const region = process.env.AZURE_SPEECH_REGION;
  if ((!key || !region) && !FAKE) {
    console.error(
      "Missing AZURE_SPEECH_KEY and/or AZURE_SPEECH_REGION.\n" +
        "Set them to the key and region of an Azure Speech resource, e.g.\n" +
        "  AZURE_SPEECH_KEY=... AZURE_SPEECH_REGION=eastus npm run gen:audio\n" +
        "  (or put both lines in a .env file at the repo root — see docs/AUDIO.md)\n" +
        "Use --dry to count strings without calling the API.",
    );
    process.exit(1);
  }

  if (TEST) {
    // Synthesize one sample per voice in the run to check the key/region/voices, without touching the repo.
    const sample = "আসসালামু আলাইকুম, ধন্যবাদ।";
    const os = await import("node:os");
    for (const st of Object.values(states).filter((x) => x.mode)) {
      const out = path.join(os.tmpdir(), `bangla-lingo-audio-test-${st.track.name}.mp3`);
      fs.writeFileSync(out, await synthesize(sample, { key, region, voice: st.track.azure }));
      console.log(`✓ ${st.track.label} works. Test clip: ${out}\n  Listen: open "${out}"   (macOS)`);
    }
    console.log("Then run the full job: npm run gen:audio");
    return;
  }

  fs.mkdirSync(AUDIO_DIR, { recursive: true });
  // Result per voice: everything already there that is still wanted, plus what this run makes.
  const items = {};
  for (const st of Object.values(states)) {
    items[st.track.name] = {};
    if (st.mode) {
      for (const s of st.all) if (st.exists(s)) items[st.track.name][s] = clipFile(s, st.track);
    } else {
      Object.assign(items[st.track.name], st.raw); // not in this run: untouched
    }
  }

  let done = 0;
  const failures = [];
  const queue = Object.values(states).flatMap((st) => st.todo.map((text) => ({ st, text })));
  const total = queue.length;
  async function worker() {
    while (queue.length) {
      const { st, text } = queue.shift();
      const file = clipFile(text, st.track);
      try {
        let buf;
        const tries = speechFor(text);
        for (const say of tries) {
          try { buf = await synthesize(say, { key, region, voice: st.track.azure }); break; }
          catch (e) { if (say === tries.at(-1)) throw e; }
        }
        const out = path.join(AUDIO_DIR, file);
        fs.writeFileSync(`${out}.tmp`, buf);
        fs.renameSync(`${out}.tmp`, out);
        items[st.track.name][text] = file;
      } catch (err) {
        failures.push({ text: `${st.track.name}: ${text}`, err: err.message });
        if (/HTTP 40[13]/.test(err.message)) queue.length = 0; // auth problem: stop early
      }
      done++;
      if (done % 50 === 0 || done === total) console.log(`  ${done}/${total}`);
    }
  }
  await Promise.all(Array.from({ length: CONCURRENCY }, worker));

  // Remove clip files that no voice's manifest entry references any more (a voice outside this run keeps its own).
  const keep = new Set(Object.values(items).flatMap((it) => Object.values(it)));
  let removed = 0;
  for (const f of fs.readdirSync(AUDIO_DIR)) {
    if (f.endsWith(".mp3") && !keep.has(f)) {
      fs.unlinkSync(path.join(AUDIO_DIR, f));
      removed++;
    }
  }

  // A voice that is not part of this run (or has nothing yet) keeps whatever the manifest already held.
  const extra = { ...Object.fromEntries(Object.entries(prev.voices).map(([id, v]) => [id, v.items])) };
  for (const st of Object.values(states)) if (st.track !== DEFAULT_TRACK) extra[st.track.azure] = items[st.track.name];
  const nab = states.nabanita;
  const defaultItems = items.nabanita;
  writeManifest(nab.mode ? DEFAULT_TRACK.azure : prev.voice, defaultItems, extra);
  const counts = Object.values(states).map((st) => `${st.track.name} ${Object.keys(items[st.track.name]).length}`).join(", ");
  console.log(`Manifest: ${rel(MANIFEST)} (${counts} clips, ${removed} stale files removed)`);
  if (failures.length) {
    console.error(`${failures.length} failed:`);
    for (const f of failures.slice(0, 20)) console.error(`  ${f.text}: ${f.err}`);
    process.exit(1);
  }
}

// ---------------------------------------------------------------------------
// Audition: candidate renderings of a few letter names, to pick a strategy by ear.

const htmlEscape = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const LABELS = {
  a: "(a) bare glyph, today's behaviour",
  b: "(b) vowel spelled out",
  c: "(c) with ো (kō-style)",
  d: "(d) full spoken name",
  e: "(e) SSML IPA phoneme (experimental)",
};

/** The letter audition uses the default voice. */
const VOICE = DEFAULT_TRACK.azure;

async function audition() {
  const extra = process.argv.slice(2).filter((a) => !a.startsWith("--")).map(audioKey).filter(Boolean);
  const glyphs = extra.length ? [...new Set([...AUDITION_LETTERS, ...extra])] : AUDITION_LETTERS;
  const rows = [];
  for (const g of glyphs) {
    const e = LETTERS.letters.get(g);
    if (!e) { console.warn(`skip ${g}: not in ${rel(LETTER_NAMES)}`); continue; }
    const cand = letterCandidates(e);
    const seen = new Map();
    const list = [];
    for (const k of STRATEGIES) {
      const item = cand[k];
      if (!item) continue;
      const id = JSON.stringify(item);
      list.push({ k, item, same: seen.get(id) });
      if (!seen.has(id)) seen.set(id, k);
    }
    rows.push({ e, list, current: letterStrategy(e, LETTERS.defaults) });
  }
  console.log(`Voice: ${VOICE}`);
  for (const { e, list, current } of rows) {
    console.log(`${e.glyph}  ${e.tr}  (now: ${current})`);
    for (const { k, item, same } of list) console.log(`  ${k}: ${item.text ?? item.ssml}${same ? `  [same as ${same}]` : ""}`);
  }
  if (DRY) return;

  const key = process.env.AZURE_SPEECH_KEY;
  const region = process.env.AZURE_SPEECH_REGION;
  if (!key || !region) {
    console.error("Missing AZURE_SPEECH_KEY and/or AZURE_SPEECH_REGION (see docs/AUDIO.md). Add --dry to only list the candidates.");
    process.exit(1);
  }
  // Clear the previous letter audition only; a voices audition in audio-audition/voices/ stays.
  fs.mkdirSync(AUDITION_DIR, { recursive: true });
  for (const f of fs.readdirSync(AUDITION_DIR)) if (f !== "voices") fs.rmSync(path.join(AUDITION_DIR, f), { recursive: true, force: true });
  let n = 0;
  for (const [ri, row] of rows.entries()) {
    for (const c of row.list) {
      if (c.same) continue;
      c.file = `${String(ri + 1).padStart(2, "0")}-${c.k}.mp3`;
      try {
        fs.writeFileSync(path.join(AUDITION_DIR, c.file), await synthesize(c.item, { key, region }));
        n++;
      } catch (err) {
        c.error = err.message;
        c.file = undefined;
        if (/HTTP 40[13]/.test(err.message)) { console.error(err.message); process.exit(1); }
      }
    }
  }
  const files = new Map(rows.flatMap((r) => r.list.filter((c) => c.file).map((c) => [`${r.e.glyph}:${c.k}`, c.file])));
  const body = rows.map(({ e, list, current }) => {
    const items = list.map((c) => {
      const file = c.file ?? (c.same && files.get(`${e.glyph}:${c.same}`));
      const player = file
        ? `<audio controls preload="none" src="${file}"></audio>`
        : `<span class="err">not available${c.error ? `: ${htmlEscape(c.error.slice(0, 160))}` : ""}</span>`;
      return `<li${c.k === current ? ' class="now"' : ""}><b>${LABELS[c.k]}</b>${c.k === current ? " <i>current</i>" : ""}` +
        `<code lang="bn">${htmlEscape(c.item.text ?? c.item.ssml)}</code>${c.same ? ` <small>same text as (${c.same})</small>` : ""}${player}</li>`;
    }).join("\n");
    return `<section><h2><span lang="bn">${htmlEscape(e.glyph)}</span> · ${htmlEscape(e.tr)} <small>/${htmlEscape(e.ipa ?? "")}/ · ${e.kind}</small></h2><ul>${items}</ul></section>`;
  }).join("\n");
  const html = `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Letter-name audition</title>
<style>body{font:16px/1.4 system-ui,sans-serif;max-width:46rem;margin:2rem auto;padding:0 1rem;color:#222}
h2{margin:1.6rem 0 .4rem}h2 span{font-size:2rem}small{color:#666;font-weight:normal}ul{list-style:none;padding:0}
li{display:grid;gap:.25rem;padding:.6rem;border:1px solid #ddd;border-radius:.5rem;margin:.4rem 0}li.now{border-color:#888;background:#f6f6f6}
code{font-size:1.1rem}audio{width:100%}.err{color:#a00}
@media (prefers-color-scheme:dark){body{background:#111;color:#eee}li{border-color:#444}li.now{background:#222}small{color:#aaa}}</style>
<h1>Letter-name audition</h1>
<p>Voice <code>${VOICE}</code>. Each letter below is rendered several ways; listen and note which letter (a–e) sounds right.
To apply a pick for a whole kind, change <code>"defaults"</code> in <code>content/script/letter-names.json</code>
(e.g. <code>"consonant": "c"</code>); for a single letter, set <code>"strategy"</code> on its entry. Then run <code>npm run gen:audio</code>.</p>
${body}
</html>
`;
  fs.writeFileSync(path.join(AUDITION_DIR, "index.html"), html);
  console.log(`\n✓ ${n} clips in ${path.relative(process.cwd(), AUDITION_DIR) || AUDITION_DIR}/  Open: open "${path.join(AUDITION_DIR, "index.html")}"   (macOS)`);
}

// ---------------------------------------------------------------------------
// Voice audition: 5 course sentences in both voices, side by side.

/** Five multi-word sentences spread evenly through the sorted course strings (deterministic). */
export function auditionSentences(strings, n = 5) {
  const pool = strings.filter((s) => !s.startsWith(LETTER_PREFIX) && /\s/.test(s) && s.split(/\s+/).length >= 4 && s.split(/\s+/).length <= 9);
  if (pool.length <= n) return pool;
  return Array.from({ length: n }, (_, i) => pool[Math.floor(((i + 0.5) * pool.length) / n)]);
}

async function voicesAudition() {
  const { good, meta } = collect();
  const samples = auditionSentences([...good].sort());
  const chars = samples.reduce((n, s) => n + [...s].length, 0);
  console.log(`Voice audition: ${samples.length} sentences x ${Object.keys(TRACKS).length} voices (${chars * 2} characters)`);
  for (const [i, t] of samples.entries()) console.log(`  ${i + 1}. ${t}${meta.get(t)?.en ? `   (${meta.get(t).en})` : ""}`);
  if (DRY) return;
  const key = process.env.AZURE_SPEECH_KEY;
  const region = process.env.AZURE_SPEECH_REGION;
  if (!key || !region) {
    console.error("Missing AZURE_SPEECH_KEY and/or AZURE_SPEECH_REGION (see docs/AUDIO.md). Add --dry to only list the sentences.");
    process.exit(1);
  }
  fs.rmSync(VOICES_AUDITION_DIR, { recursive: true, force: true });
  fs.mkdirSync(VOICES_AUDITION_DIR, { recursive: true });
  const rows = [];
  for (const [i, text] of samples.entries()) {
    const row = { text, ...meta.get(text), files: {} };
    for (const track of Object.values(TRACKS)) {
      const file = `${String(i + 1).padStart(2, "0")}-${track.name}.mp3`;
      try {
        fs.writeFileSync(path.join(VOICES_AUDITION_DIR, file), await synthesize(text, { key, region, voice: track.azure }));
        row.files[track.name] = file;
      } catch (err) {
        row.files[track.name] = { error: err.message };
        if (/HTTP 40[13]/.test(err.message)) { console.error(err.message); process.exit(1); }
      }
    }
    rows.push(row);
  }
  const player = (v) => (typeof v === "string"
    ? `<audio controls preload="none" src="${v}"></audio>`
    : `<span class="err">not available: ${htmlEscape(String(v.error).slice(0, 160))}</span>`);
  const body = rows.map((r, i) =>
    `<section><h2>${i + 1}. <span lang="bn">${htmlEscape(r.text)}</span></h2>${r.tr ? `<p><i>${htmlEscape(r.tr)}</i></p>` : ""}` +
    `${r.en ? `<p>${htmlEscape(r.en)}</p>` : ""}<div class="pair">` +
    Object.values(TRACKS).map((t) => `<div><b>${t.label}</b>${player(r.files[t.name])}</div>`).join("") +
    `</div></section>`).join("\n");
  const html = `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Voice audition</title>
<style>body{font:16px/1.4 system-ui,sans-serif;max-width:46rem;margin:2rem auto;padding:0 1rem;color:#222}
h2{margin:1.6rem 0 .2rem}h2 span{font-size:1.5rem}.pair{display:grid;grid-template-columns:1fr 1fr;gap:.75rem}
.pair>div{padding:.6rem;border:1px solid #ddd;border-radius:.5rem}audio{width:100%;margin-top:.3rem}.err{color:#a00}
@media (max-width:34rem){.pair{grid-template-columns:1fr}}
@media (prefers-color-scheme:dark){body{background:#111;color:#eee}.pair>div{border-color:#444}}</style>
<h1>Voice audition</h1>
<p>The same five course sentences in each voice. Female is the default; the male voice says the lines of the male characters (see <code>content/audio/cast.json</code>).</p>
${body}
</html>
`;
  fs.writeFileSync(path.join(VOICES_AUDITION_DIR, "index.html"), html);
  console.log(`\n✓ ${samples.length * Object.keys(TRACKS).length} clips in ${path.relative(process.cwd(), VOICES_AUDITION_DIR) || VOICES_AUDITION_DIR}/  Open: open "${path.join(VOICES_AUDITION_DIR, "index.html")}"   (macOS)`);
}

// Run only when executed directly, so tests can import the letter-name helpers.
if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
