"use client";

import { useEffect, useRef, useState } from "react";
import type { YearInReview } from "@/lib/profile/year";
import { cardFile, drawYearCard, loadCardFonts, YEAR_TITLE } from "@/lib/profile/yearCard";

/** December's "My Bangla year" card: drawn on demand, then shared or saved as a picture. */
export function YearCard({ year }: { year: YearInReview }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [url, setUrl] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  useEffect(() => () => void (url && URL.revokeObjectURL(url)), [url]);

  const make = async () => {
    if (!canvas.current) return;
    setBusy(true);
    await loadCardFonts();
    drawYearCard(canvas.current, year);
    const f = await cardFile(canvas.current, year.year);
    setBusy(false);
    if (!f) {
      setMsg("Couldn't draw the picture on this device.");
      return;
    }
    setFile(f);
    setUrl(URL.createObjectURL(f));
  };

  const canShare = !!file && typeof navigator !== "undefined" && !!navigator.canShare?.({ files: [file] });
  const share = async () => {
    if (!file) return;
    try {
      await navigator.share({ files: [file], title: `My Bangla year ${year.year}` });
    } catch {
      // cancelled: nothing to do
    }
  };

  return (
    <section aria-labelledby="year-h" className="card mt-8 flex flex-col gap-4 p-5" data-testid="year-card">
      <div>
        <h2 id="year-h" className="text-xl font-black">
          Your Bangla year {year.year}
        </h2>
        <p className="mt-1 font-semibold text-muted">
          <span lang="bn" className="font-bold text-ink">
            {YEAR_TITLE.bn}
          </span>{" "}
          ({YEAR_TITLE.tr}: {YEAR_TITLE.en}). A picture of your year to keep or share.
        </p>
      </div>
      <canvas ref={canvas} className="hidden" aria-hidden />
      {url ? (
        <>
          {/* eslint-disable-next-line @next/next/no-img-element -- a local blob, not an optimisable asset */}
          <img src={url} alt={`My Bangla year ${year.year}: ${year.lessons} lessons, ${year.words} words, best streak ${year.bestStreak} days.`} className="mx-auto w-full max-w-[16rem] rounded-2xl shadow-md" />
          <div className="flex flex-wrap gap-3">
            {canShare && (
              <button type="button" className="btn btn-primary flex-1" onClick={share}>
                Share
              </button>
            )}
            <a href={url} download={file?.name} className={`btn flex-1 ${canShare ? "btn-ghost" : "btn-primary"}`}>
              Save picture
            </a>
          </div>
        </>
      ) : (
        <button type="button" className="btn btn-primary" onClick={make} disabled={busy}>
          {busy ? "Drawing…" : "Make my card"}
        </button>
      )}
      {msg && (
        <p role="status" className="font-bold text-accent-dark">
          {msg}
        </p>
      )}
    </section>
  );
}
