// Light structural guards for the placement JSON (the full checks live in
// content/scripts/validate-placement.mjs). Pure.
import { BANDS, SKILLS, type ItemBank, type PlacementConfig, type ReaderProbe } from "./types";

const TYPES = new Set(["select_translation", "listen_select", "script_recognize", "listen_meaning", "fill_blank", "reading"]);

export function isItemBank(v: unknown): v is ItemBank {
  const b = v as ItemBank | null;
  return (
    !!b &&
    Array.isArray(b.items) &&
    b.items.length > 0 &&
    b.items.every(
      (i) =>
        typeof i?.id === "string" &&
        (BANDS as readonly string[]).includes(i.band) &&
        (SKILLS as readonly string[]).includes(i.skill) &&
        !!i.exercise &&
        TYPES.has(i.exercise.type) &&
        Array.isArray((i.exercise as { options?: unknown }).options) &&
        Number.isInteger((i.exercise as { answer?: unknown }).answer),
    )
  );
}

const isChoice = (q: { options?: unknown; answer?: unknown } | undefined) =>
  !!q && Array.isArray(q.options) && q.options.every((o) => typeof o === "string") && Number.isInteger(q.answer);
const isBn = (t: { bn?: unknown; tr?: unknown; en?: unknown } | undefined) =>
  !!t && typeof t.bn === "string" && typeof t.tr === "string" && typeof t.en === "string";

/** The reading check (reading-probe.json): an everyday and a formal passage, and a word list. */
export function isReaderProbe(v: unknown): v is ReaderProbe {
  const p = v as ReaderProbe | null;
  return (
    !!p &&
    Array.isArray(p.passages) &&
    ["everyday", "formal"].every((k) => p.passages.some((x) => x?.kind === k)) &&
    p.passages.every(
      (x) => typeof x.id === "string" && Array.isArray(x.lines) && x.lines.every(isBn) && Array.isArray(x.questions) && x.questions.every(isChoice),
    ) &&
    Array.isArray(p.vocab) &&
    p.vocab.length > 0 &&
    p.vocab.every((w) => typeof w?.id === "string" && isBn(w) && (w.fake === true || isChoice(w.check)))
  );
}

export function isPlacementConfig(v: unknown): v is PlacementConfig {
  const c = v as PlacementConfig | null;
  return (
    !!c &&
    Array.isArray(c.bands) &&
    !!c.skills &&
    !!c.stages?.routing?.slots &&
    Array.isArray(c.stages.blockSlots) &&
    !!c.stages.final &&
    !!c.earlyStop &&
    !!c.scoring &&
    !!c.routes &&
    Array.isArray(c.background?.questions)
  );
}
