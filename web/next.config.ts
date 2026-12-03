import fs from "node:fs";
import path from "node:path";
import type { NextConfig } from "next";
import { parseManifest, voiceIndexes, voiceIndexSummary, writeVoiceIndexes, type ManifestParts } from "./src/lib/audio-index";
import { buildLetterNames } from "./src/lib/letterNames";

/**
 * Pre-generated audio manifest (content/audio/manifest.json, written by `npm run gen:audio`).
 * Only the default voice's `items` are inlined into the client bundle (BL_AUDIO_MANIFEST). Every other
 * voice is written as its own static JSON under public/audio-index/ and fetched on demand
 * (BL_AUDIO_VOICES says where; see src/lib/audio-index.ts and src/lib/speech.ts). A missing or invalid
 * file just means "no recorded audio".
 */
function loadAudioManifest(): ManifestParts {
  const contentDir = process.env.CONTENT_DIR
    ? path.resolve(process.env.CONTENT_DIR)
    : path.join(process.cwd(), "..", "content");
  try {
    return parseManifest(JSON.parse(fs.readFileSync(path.join(contentDir, "audio", "manifest.json"), "utf8")));
  } catch {
    return parseManifest({});
  }
}

const AUDIO_MANIFEST = loadAudioManifest();
const VOICE_INDEXES = voiceIndexes(AUDIO_MANIFEST);
writeVoiceIndexes(VOICE_INDEXES, path.join(process.cwd(), "public"));

/**
 * Cast (content/audio/cast.json): which recorded voice says each speaker's lines in dialogues and stories.
 * Inlined at build time; a missing file means everyone gets the default voice.
 */
function audioCast(): string {
  const contentDir = process.env.CONTENT_DIR
    ? path.resolve(process.env.CONTENT_DIR)
    : path.join(process.cwd(), "..", "content");
  try {
    const c = JSON.parse(fs.readFileSync(path.join(contentDir, "audio", "cast.json"), "utf8"));
    return JSON.stringify({
      default: typeof c.default === "string" ? c.default : "nabanita",
      speakers: c && typeof c.speakers === "object" && c.speakers ? c.speakers : {},
    });
  } catch {
    return JSON.stringify({ default: "nabanita", speakers: {} });
  }
}

/**
 * Letter names (content/script/letter-names.json): shown under the glyph and used to play a letter
 * by itself (see src/lib/letterNames.ts). Inlined at build time; a missing file means no names.
 */
function letterNames(): string {
  const contentDir = process.env.CONTENT_DIR
    ? path.resolve(process.env.CONTENT_DIR)
    : path.join(process.cwd(), "..", "content");
  try {
    const doc = JSON.parse(fs.readFileSync(path.join(contentDir, "script", "letter-names.json"), "utf8"));
    return JSON.stringify(buildLetterNames(doc));
  } catch {
    return "{}";
  }
}

// The repo root (web/ lives one level below it). Course data is read from ../content at run time by
// some routes, so the file tracer must be allowed to look outside web/. On Vercel this needs
// "Include files outside the root directory in the Build Step" (see docs/DEPLOY.md).
const REPO_ROOT = path.resolve(process.cwd(), "..");

// Search engines stay out during the private beta. Set NEXT_PUBLIC_ALLOW_INDEXING=1 to allow them, or
// NEXT_PUBLIC_INDEX_WORD_PAGES=1 to open only the public word pages (/bengali...). Mirrors src/lib/indexing.ts.
const ALLOW_INDEXING = process.env.NEXT_PUBLIC_ALLOW_INDEXING === "1";
const INDEX_WORD_PAGES = ALLOW_INDEXING || process.env.NEXT_PUBLIC_INDEX_WORD_PAGES === "1";

const SECURITY_HEADERS = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  // Microphone only for this origin (speaking practice); nothing else is used.
  { key: "Permissions-Policy", value: "microphone=(self), camera=(), geolocation=(), payment=(), usb=()" },
  // Not embeddable anywhere. Deliberately no script/style CSP: Next injects inline scripts.
  { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
  { key: "X-Frame-Options", value: "DENY" },
];

/**
 * Files the flashcard-deck export fetches in the browser (src/lib/deck): sql.js's WebAssembly and the
 * Bengali font embedded in decks (Noto Sans Bengali, OFL-1.1). Copied from node_modules into
 * public/deck/ whenever the config loads (dev, build, e2e builds); the folder is git-ignored.
 */
function copyDeckAssets(): void {
  const nm = path.join(process.cwd(), "node_modules");
  const files: [string, string][] = [
    // The .wasm must match the installed sql.js JavaScript (not the copy inside anki-apkg-export).
    [path.join(nm, "sql.js/dist/sql-wasm.wasm"), "sql-wasm.wasm"],
    [path.join(nm, "@fontsource/noto-sans-bengali/files/noto-sans-bengali-bengali-400-normal.woff"), "NotoSansBengali-400.woff"],
    [path.join(nm, "@fontsource/noto-sans-bengali/files/noto-sans-bengali-bengali-700-normal.woff"), "NotoSansBengali-700.woff"],
  ];
  const out = path.join(process.cwd(), "public", "deck");
  try {
    fs.mkdirSync(out, { recursive: true });
    for (const [from, name] of files) {
      const to = path.join(out, name);
      const src = fs.statSync(from);
      const dst = fs.statSync(to, { throwIfNoEntry: false });
      if (!dst || dst.size !== src.size) fs.copyFileSync(from, to);
    }
  } catch (e) {
    console.warn("[deck] could not copy export assets:", (e as Error).message);
  }
}
copyDeckAssets();

const TRACE_EXCLUDES = [
  "./node_modules/sharp/**/*",
  "./node_modules/@img/**/*",
  "./public/audio/**/*",
  "./public/audio-index/**/*",
  "./public/deck/**/*", // flashcard-export assets: fetched by the browser only
  "../content/audio/*.mp3",
];

const nextConfig: NextConfig = {
  // The e2e suite builds the demo-fixture variant into its own folder (e2e/servers.mjs).
  ...(process.env.NEXT_DIST_DIR ? { distDir: process.env.NEXT_DIST_DIR } : {}),
  cacheComponents: true,
  partialPrefetching: true,
  env: {
    BL_AUDIO_MANIFEST: JSON.stringify({ voice: AUDIO_MANIFEST.voice, items: AUDIO_MANIFEST.items }),
    BL_AUDIO_VOICES: JSON.stringify(voiceIndexSummary(VOICE_INDEXES)),
    BL_AUDIO_CAST: audioCast(),
    BL_LETTER_NAMES: letterNames(),
  },
  outputFileTracingRoot: REPO_ROOT,
  // harfbuzzjs (share cards with Bengali text) loads its .wasm from next to its own file, so it must
  // stay an external node module rather than be bundled.
  serverExternalPackages: ["harfbuzzjs"],
  // Files read with fs at request time are invisible to the tracer unless listed here (paths are
  // relative to web/). Without them a serverless deployment would silently fall back to the demo fixture.
  outputFileTracingIncludes: {
    "/*": [
      "../content/course.json",
      "../content/units/**/*.json",
      "../content/script/**/*.json",
      "../content/lexicon/**/*.json",
      "../content/plans/**/*.json",
      "../content/assumed/**/*.json",
      "../content/placement/**/*.json",
      "../content/formality/**/*.json",
      "../content/stories/**/*.json",
      "../content/family/**/*.json",
      "../content/audio/manifest.json",
      "../content/sources/**/*.json",
      "../content/library/**/*.json",
      "src/fixtures/**/*.json",
    ],
    // Share cards (opengraph-image routes) read these fonts and HarfBuzz's wasm with fs.
    "/bengali/**": [
      "./node_modules/@fontsource/noto-sans-bengali/files/noto-sans-bengali-bengali-700-normal.woff",
      "./node_modules/@fontsource/nunito/files/nunito-latin-800-normal.woff",
      "./node_modules/@fontsource/nunito/files/nunito-latin-900-normal.woff",
      "./node_modules/harfbuzzjs/dist/harfbuzz.wasm",
    ],
  },
  // Keep big files that no function reads out of the serverless bundles. The app never uses next/image
  // (so sharp and its ~45 MB of native libvips builds are dead weight), and the audio clips and the
  // generated per-voice indexes are static files served from the CDN, never read with fs. See
  // docs/DEPLOY.md, "Keeping deployment storage low".
  outputFileTracingExcludes: {
    "/*": TRACE_EXCLUDES,
    // The shared server trace (next-server.js.nft.json) is matched by this key, not by "/*".
    "next-server": TRACE_EXCLUDES,
  },
  async headers() {
    return [
      { source: "/:path*", headers: SECURITY_HEADERS },
      ...(ALLOW_INDEXING
        ? []
        : [
            {
              // Every path, except /bengali and /bengali/... when the word pages are opened.
              source: INDEX_WORD_PAGES ? "/:path((?!bengali(?:/|$)).*)" : "/:path*",
              headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow" }],
            },
          ]),
    ];
  },
  turbopack: {
    root: REPO_ROOT,
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
