"use client";

import { useId, useState } from "react";
import { buildDeck } from "@/lib/deck/apkg";
import { audioUrl } from "@/lib/offline/cache-names";
import type { ReviewWord } from "@/lib/review/types";
import { resolveSpeech } from "@/lib/speech";

/** Average size of a recorded clip, for the "about N MB" estimate. */
const CLIP_BYTES = 15_000;
const FILE_NAME = "banglalingo-my-words.apkg";

type State =
  | { kind: "idle" }
  | { kind: "working"; done: number; total: number }
  | { kind: "done"; notes: number; clips: number; missing: number }
  | { kind: "error" };

async function fetchBytes(url: string): Promise<Uint8Array | undefined> {
  const res = await fetch(url);
  return res.ok ? new Uint8Array(await res.arrayBuffer()) : undefined;
}

function download(bytes: Uint8Array) {
  const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: "application/octet-stream" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = FILE_NAME;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/**
 * "Download my words as a flashcard deck": an .apkg file (the open deck format most spaced-repetition
 * flashcard apps import) with Bengali, romanization, English and the recorded audio, two cards per
 * word. Everything is built on the device from the learner's own word list.
 */
export function DeckExport({ words }: { words: ReviewWord[] }) {
  const [withAudio, setWithAudio] = useState(true);
  const [state, setState] = useState<State>({ kind: "idle" });
  const audioId = useId();
  const deckWords = words.filter((w) => !w.letter);
  const clipCount = deckWords.filter((w) => resolveSpeech(w.bn).file).length;
  const mb = Math.max(0.1, (clipCount * CLIP_BYTES) / 1e6).toFixed(1);
  if (deckWords.length === 0) return null;

  const run = async () => {
    setState({ kind: "working", done: 0, total: 1 });
    try {
      const { bytes, notes, clips } = await buildDeck(
        "BanglaLingo: my words",
        deckWords.map((w) => ({ id: w.id, bn: w.bn, tr: w.tr, en: w.en, unitTitle: w.unitTitle, audio: resolveSpeech(w.bn).file })),
        {
          withAudio,
          locateFile: () => "/deck/sql-wasm.wasm",
          fetchFile: (name, kind) => fetchBytes(kind === "font" ? `/deck/${name.replace(/^_/, "")}` : audioUrl(name)),
          onProgress: (done, total) => setState({ kind: "working", done, total }),
        },
      );
      download(bytes);
      setState({ kind: "done", notes, clips, missing: withAudio ? clipCount - clips : 0 });
    } catch {
      setState({ kind: "error" });
    }
  };

  const working = state.kind === "working";
  return (
    <details className="rounded-2xl border-2 border-line bg-surface px-4 py-3">
      <summary className="cursor-pointer font-extrabold text-brand-dark">Download as flashcards</summary>
      <p className="mt-2 text-sm font-semibold text-pretty text-muted">
        A deck file (.apkg) for spaced-repetition flashcard apps: {deckWords.length} {deckWords.length === 1 ? "word" : "words"}, each as
        Bengali → English and English → Bengali. Download it again later to update the same deck.
      </p>
      <label htmlFor={audioId} className="mt-3 flex min-h-11 items-center gap-2 font-bold">
        <input id={audioId} type="checkbox" className="size-5" checked={withAudio} disabled={working} onChange={(e) => setWithAudio(e.target.checked)} />
        Include audio{clipCount > 0 && <span className="font-semibold text-muted">(about {mb} MB)</span>}
      </label>
      <button type="button" className="btn btn-primary mt-2 !px-5 !text-base" disabled={working} onClick={() => void run()}>
        {working ? `Preparing… ${Math.round((100 * state.done) / Math.max(1, state.total))}%` : "Download deck"}
      </button>
      <p role="status" className="mt-2 text-sm font-bold text-pretty empty:hidden">
        {state.kind === "done" &&
          `Saved ${FILE_NAME}: ${state.notes} words${state.clips ? `, ${state.clips} with audio` : ""}. Open it with your flashcard app.${
            state.missing > 0 ? ` ${state.missing} clips couldn't be fetched (offline?) and were left out.` : ""
          }`}
        {state.kind === "error" && "Couldn't build the deck. Check your connection and try again."}
      </p>
    </details>
  );
}
