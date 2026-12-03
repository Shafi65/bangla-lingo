// Voice names and the cast (speaker -> voice). Pure: no React, no DOM, so server code can use it too.

/** The recorded voices. `nabanita` is the default voice. */
export type VoiceName = "nabanita" | "pradeep";
export const DEFAULT_VOICE: VoiceName = "nabanita";
/** Azure voice behind each name (the key of the manifest's `voices` map for the non-default voice). */
export const AZURE_VOICES: Record<VoiceName, string> = {
  nabanita: "bn-BD-NabanitaNeural",
  pradeep: "bn-BD-PradeepNeural",
};

export interface Cast {
  default: VoiceName;
  speakers: Map<string, VoiceName>;
}

const isVoice = (v: unknown): v is VoiceName => v === "nabanita" || v === "pradeep";

/** Same matching as content/scripts/gen-audio.mjs (speakerKey): case-insensitive, a trailing "(note)" ignored. */
export const speakerKey = (s: string) =>
  s.normalize("NFC").replace(/\s*\([^)]*\)\s*$/, "").trim().replace(/\s+/g, " ").toLowerCase();

export function parseCast(raw: unknown): Cast {
  const c = (raw ?? {}) as { default?: unknown; speakers?: unknown };
  const speakers = new Map<string, VoiceName>();
  if (c.speakers && typeof c.speakers === "object") {
    for (const [label, v] of Object.entries(c.speakers)) if (isVoice(v) && speakerKey(label)) speakers.set(speakerKey(label), v);
  }
  return { default: isVoice(c.default) ? c.default : DEFAULT_VOICE, speakers };
}

/** The voice for a speaker label in `cast`; unknown or missing labels get the cast's default voice. */
export function castVoiceIn(cast: Cast, speaker: string | undefined): VoiceName {
  return (speaker ? cast.speakers.get(speakerKey(speaker)) : undefined) ?? cast.default;
}
