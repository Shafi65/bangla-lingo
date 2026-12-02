// Build-time split of content/audio/manifest.json (read by next.config.ts, never by the browser).
//
// The default voice's `items` stay inlined in the client bundle. Every other voice becomes its own static
// JSON under public/audio-index/<voice>.<hash>.json, which the app fetches only when it needs that voice
// (see src/lib/speech.ts). The manifest format itself is unchanged.
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

/** Folder under public/ (and URL prefix) of the per-voice index files. Not under /audio/, which is for clips. */
export const VOICE_INDEX_DIR = "audio-index";

export interface ManifestParts {
  voice: string | null;
  items: Record<string, string>;
  voices: Record<string, { items: Record<string, string> }>;
}

export interface VoiceIndexInfo {
  /** Azure voice name, the key in the manifest's `voices`. */
  azure: string;
  /** Short name used in the file name, e.g. "pradeep". */
  name: string;
  /** Public URL of the index file (content-hashed, so it can be cached for good). */
  url: string;
  /** Number of clips in it. */
  count: number;
  /** File contents. */
  json: string;
}

export function parseManifest(raw: unknown): ManifestParts {
  const m = (raw && typeof raw === "object" ? raw : {}) as { voice?: unknown; items?: unknown; voices?: unknown };
  const items = m.items && typeof m.items === "object" ? (m.items as Record<string, string>) : {};
  const voices: ManifestParts["voices"] = {};
  if (m.voices && typeof m.voices === "object") {
    for (const [id, v] of Object.entries(m.voices)) {
      const it = (v as { items?: unknown } | null)?.items;
      if (it && typeof it === "object") voices[id] = { items: it as Record<string, string> };
    }
  }
  return { voice: typeof m.voice === "string" ? m.voice : null, items, voices };
}

/** "bn-BD-PradeepNeural" -> "pradeep". */
export const shortVoiceName = (azure: string) =>
  azure.replace(/^[a-z]{2,3}-[A-Za-z]{2,4}-/, "").replace(/Neural$/, "").toLowerCase().replace(/[^a-z0-9]/g, "") || "voice";

/** One index file per non-default voice that has at least one clip. */
export function voiceIndexes(manifest: ManifestParts): VoiceIndexInfo[] {
  const out: VoiceIndexInfo[] = [];
  for (const [azure, v] of Object.entries(manifest.voices)) {
    const count = Object.keys(v.items).length;
    if (count === 0) continue;
    const name = shortVoiceName(azure);
    const json = JSON.stringify({ voice: azure, items: v.items });
    const hash = crypto.createHash("sha1").update(json).digest("hex").slice(0, 10);
    out.push({ azure, name, url: `/${VOICE_INDEX_DIR}/${name}.${hash}.json`, count, json });
  }
  return out;
}

/**
 * Writes the index files into `<publicDir>/audio-index/` (skipping ones that are already there) and
 * removes superseded ones of the same voice once they are older than a few minutes (so a build running
 * next to this one is not disturbed). Failures are ignored: the voice then simply has no index.
 */
export function writeVoiceIndexes(indexes: readonly VoiceIndexInfo[], publicDir: string): void {
  const dir = path.join(publicDir, VOICE_INDEX_DIR);
  try {
    fs.mkdirSync(dir, { recursive: true });
    const keep = new Set(indexes.map((i) => path.basename(i.url)));
    for (const i of indexes) {
      const file = path.join(dir, path.basename(i.url));
      if (fs.existsSync(file)) continue;
      const tmp = `${file}.${process.pid}.tmp`;
      fs.writeFileSync(tmp, i.json);
      fs.renameSync(tmp, file);
    }
    for (const f of fs.readdirSync(dir)) {
      if (keep.has(f) || !f.endsWith(".json")) continue;
      const full = path.join(dir, f);
      if (Date.now() - fs.statSync(full).mtimeMs > 10 * 60_000) fs.rmSync(full, { force: true });
    }
  } catch {
    // read-only file system or similar
  }
}

/** What the client needs at run time (inlined as BL_AUDIO_VOICES): per voice name, the index URL and clip count. */
export function voiceIndexSummary(indexes: readonly VoiceIndexInfo[]): Record<string, { url: string; count: number }> {
  return Object.fromEntries(indexes.map((i) => [i.name, { url: i.url, count: i.count }]));
}
