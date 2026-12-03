// Draws the "My Bangla year" picture (1080×1920, story size) on a canvas. The browser shapes the
// Bengali text itself, so the self-hosted Noto Sans Bengali renders correctly, unlike the
// server-side image libraries (see lib/og/bengali-svg.ts for that side).
import type { YearInReview } from "./year";

export const CARD_W = 1080;
export const CARD_H = 1920;

/** The title phrase, from the lexicon: আমার (amar, my) বাংলা (bangla, Bengali) বছর (bochhor, year). */
export const YEAR_TITLE = { bn: "আমার বাংলা বছর", tr: "amar bangla bochhor", en: "my Bengali year" } as const;

const C = {
  brand: "#006a4e",
  brandDark: "#00523c",
  sun: "#ffb300",
  white: "#ffffff",
  soft: "rgba(255,255,255,0.78)",
  tile: "rgba(255,255,255,0.1)",
  stitch: "rgba(255,255,255,0.55)",
};
const BN = `"Noto Sans Bengali Variable", "Noto Sans Bengali", sans-serif`;
const EN = `"Nunito Variable", "Nunito", system-ui, sans-serif`;

export interface StatTile {
  value: string;
  label: string;
}

/** The four numbers on the card, singular/plural handled. */
export function yearTiles(y: YearInReview): StatTile[] {
  const n = (v: number, one: string, many: string) => ({ value: v.toLocaleString("en"), label: v === 1 ? one : many });
  return [
    n(y.lessons, "lesson finished", "lessons finished"),
    n(y.words, "word learned", "words learned"),
    n(y.bestStreak, "best streak (day)", "best streak (days)"),
    n(y.xp, "XP earned", "XP earned"),
  ];
}

/** Make sure both faces are loaded before drawing (a canvas won't wait for them). */
export async function loadCardFonts(): Promise<void> {
  if (typeof document === "undefined" || !document.fonts) return;
  await Promise.allSettled([
    document.fonts.load(`700 120px ${BN}`, YEAR_TITLE.bn),
    document.fonts.load(`800 48px ${EN}`, "My Bengali year 0123456789"),
  ]);
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/** Shrink a font until `text` fits `max` px wide. */
function fit(ctx: CanvasRenderingContext2D, text: string, weight: number, size: number, family: string, max: number) {
  let s = size;
  do {
    ctx.font = `${weight} ${s}px ${family}`;
    if (ctx.measureText(text).width <= max) break;
    s -= 4;
  } while (s > 20);
}

export function drawYearCard(canvas: HTMLCanvasElement, y: YearInReview): void {
  canvas.width = CARD_W;
  canvas.height = CARD_H;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const mid = CARD_W / 2;

  // Ground and a running-stitch border, like a kantha quilt's edge.
  const bg = ctx.createLinearGradient(0, 0, 0, CARD_H);
  bg.addColorStop(0, C.brand);
  bg.addColorStop(1, C.brandDark);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, CARD_W, CARD_H);
  ctx.strokeStyle = C.stitch;
  ctx.lineWidth = 6;
  ctx.setLineDash([28, 18]);
  roundRect(ctx, 48, 48, CARD_W - 96, CARD_H - 96, 56);
  ctx.stroke();
  ctx.setLineDash([]);

  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";

  // Title.
  ctx.fillStyle = C.white;
  fit(ctx, YEAR_TITLE.bn, 700, 120, BN, CARD_W - 200);
  ctx.fillText(YEAR_TITLE.bn, mid, 300);
  ctx.fillStyle = C.soft;
  ctx.font = `700 40px ${EN}`;
  ctx.fillText(`${YEAR_TITLE.tr} · ${YEAR_TITLE.en}`, mid, 370);
  ctx.fillStyle = C.sun;
  ctx.font = `900 200px ${EN}`;
  ctx.fillText(String(y.year), mid, 590);

  // Four tiles, two by two.
  const tiles = yearTiles(y);
  const tw = 420;
  const th = 240;
  const gap = 40;
  const x0 = mid - tw - gap / 2;
  const y0 = 680;
  tiles.forEach((t, i) => {
    const x = x0 + (i % 2) * (tw + gap);
    const ty = y0 + Math.floor(i / 2) * (th + gap);
    ctx.fillStyle = C.tile;
    roundRect(ctx, x, ty, tw, th, 40);
    ctx.fill();
    ctx.fillStyle = C.white;
    fit(ctx, t.value, 900, 110, EN, tw - 60);
    ctx.fillText(t.value, x + tw / 2, ty + 135);
    ctx.fillStyle = C.soft;
    fit(ctx, t.label, 700, 36, EN, tw - 50);
    ctx.fillText(t.label, x + tw / 2, ty + 195);
  });

  // The best-remembered word.
  const wy = y0 + 2 * th + gap + 60;
  if (y.strongest) {
    ctx.fillStyle = C.white;
    roundRect(ctx, 110, wy, CARD_W - 220, 420, 48);
    ctx.fill();
    ctx.fillStyle = C.brandDark;
    ctx.font = `800 40px ${EN}`;
    ctx.fillText("My strongest word", mid, wy + 80);
    fit(ctx, y.strongest.bn, 700, 150, BN, CARD_W - 320);
    ctx.fillStyle = C.brand;
    ctx.fillText(y.strongest.bn, mid, wy + 260);
    ctx.fillStyle = C.brandDark;
    const gloss = `${y.strongest.tr} · ${y.strongest.en}`;
    fit(ctx, gloss, 700, 44, EN, CARD_W - 320);
    ctx.fillText(gloss, mid, wy + 350);
  } else {
    ctx.fillStyle = C.white;
    ctx.font = `800 52px ${EN}`;
    ctx.fillText("Every word counts.", mid, wy + 200);
  }

  // Footer.
  ctx.fillStyle = C.sun;
  ctx.font = `900 56px ${EN}`;
  ctx.fillText("BanglaLingo", mid, CARD_H - 210);
  ctx.fillStyle = C.soft;
  ctx.font = `700 36px ${EN}`;
  ctx.fillText("Learning Bengali, one day at a time", mid, CARD_H - 150);
}

/** The card as a PNG file. */
export function cardFile(canvas: HTMLCanvasElement, year: number): Promise<File | null> {
  return new Promise((resolve) =>
    canvas.toBlob((b) => resolve(b ? new File([b], `my-bangla-year-${year}.png`, { type: "image/png" }) : null), "image/png"),
  );
}
