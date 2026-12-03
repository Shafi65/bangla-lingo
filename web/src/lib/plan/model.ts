// The practice plan: an "implementation intention" ("When it's 7:30, after my tea, I'll do one lesson").
// Pure data and helpers; no clock reads here except through arguments, so nothing runs during prerender.

export const PLAN_KEY = "banglalingo.plan.v1";

export const PRESET_IDS = ["tea", "commute", "lunch", "afterwork", "bed", "custom"] as const;
export type PresetId = (typeof PRESET_IDS)[number];

/** Time presets: a starting time the learner can still change. `custom` has no fixed time. */
export const PRESETS: Record<PresetId, { label: string; sub: string; time: string; emoji: string; hint: string }> = {
  tea: { label: "Morning tea", sub: "About 7:30 AM", time: "07:30", emoji: "☕", hint: "have my tea" },
  commute: { label: "Commute", sub: "About 8:30 AM", time: "08:30", emoji: "🚌", hint: "get on the bus" },
  lunch: { label: "Lunch", sub: "About 12:30 PM", time: "12:30", emoji: "🍚", hint: "finish lunch" },
  afterwork: { label: "After work", sub: "About 6:00 PM", time: "18:00", emoji: "🌆", hint: "get home" },
  bed: { label: "Before bed", sub: "About 9:30 PM", time: "21:30", emoji: "🌙", hint: "brush my teeth" },
  custom: { label: "Another time", sub: "Pick your own", time: "19:00", emoji: "", hint: "sit down with a cup of tea" },
};

export const DAY_MODES = ["everyday", "weekdays", "custom"] as const;
export type DaysMode = (typeof DAY_MODES)[number];

/** 0 = Sunday ... 6 = Saturday (same as Date#getDay). Listed Monday first for display. */
export const DAY_ORDER = [1, 2, 3, 4, 5, 6, 0] as const;
export const DAY_SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;
export const DAY_LONG = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"] as const;
export const DAY_ICS = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"] as const;

export const ANCHOR_MAX = 60;

export interface PracticePlan {
  /** Random, made once when the plan is created and kept through edits; it is the calendar event's UID. */
  id: string;
  preset: PresetId;
  /** 24-hour "HH:MM", the learner's local wall-clock time. */
  time: string;
  days: DaysMode;
  /** Used when `days` is "custom": 0 = Sunday ... 6 = Saturday. */
  customDays: number[];
  /** What the learner does just before ("have my tea"); may be empty. */
  anchor: string;
}

/** What is stored: the plan (or null for "removed", so a removal can sync) and when it last changed. */
export interface PlanRecord {
  version: 1;
  updatedAt: number;
  plan: PracticePlan | null;
}

const oneOf = <T extends string>(list: readonly T[], v: unknown): T | undefined =>
  list.includes(v as T) ? (v as T) : undefined;

export function isValidTime(t: unknown): t is string {
  return typeof t === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(t);
}

/** Tidy what the learner typed after "After I": no control characters, no leading "after I", no end punctuation. */
export function cleanAnchor(raw: unknown): string {
  if (typeof raw !== "string") return "";
  let s = raw.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim();
  s = s.replace(/^after\s+i\s+/i, "").replace(/[\s.,;:!]+$/u, "");
  const chars = Array.from(s);
  if (chars.length > ANCHOR_MAX) s = chars.slice(0, ANCHOR_MAX).join("").trim();
  return s;
}

export function newPlanId(): string {
  try {
    if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") return crypto.randomUUID();
  } catch {
    // fall through
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function cleanDays(v: unknown): number[] {
  if (!Array.isArray(v)) return [];
  return [...new Set(v.filter((n): n is number => Number.isInteger(n) && n >= 0 && n <= 6))].sort((a, b) => a - b);
}

/** Parse an untrusted plan; null when unusable. */
export function sanitizePlan(v: unknown): PracticePlan | null {
  if (!v || typeof v !== "object") return null;
  const o = v as Record<string, unknown>;
  if (!isValidTime(o.time)) return null;
  const id = typeof o.id === "string" && o.id.length > 0 && o.id.length <= 80 && /^[\w-]+$/.test(o.id) ? o.id : null;
  if (!id) return null;
  return {
    id,
    preset: oneOf(PRESET_IDS, o.preset) ?? "custom",
    time: o.time,
    days: oneOf(DAY_MODES, o.days) ?? "everyday",
    customDays: cleanDays(o.customDays),
    anchor: cleanAnchor(o.anchor),
  };
}

/** Parse an untrusted stored or synced record; null when unusable. */
export function sanitizePlanRecord(v: unknown): PlanRecord | null {
  if (!v || typeof v !== "object") return null;
  const o = v as Record<string, unknown>;
  if (o.version !== 1) return null;
  const updatedAt = typeof o.updatedAt === "number" && Number.isFinite(o.updatedAt) && o.updatedAt >= 0 ? o.updatedAt : 0;
  if (o.plan === null) return { version: 1, updatedAt, plan: null };
  const plan = sanitizePlan(o.plan);
  return plan ? { version: 1, updatedAt, plan } : null;
}

/** Last writer wins; a removal is a record with no plan, so it wins too. Ties keep the local record. */
export function mergePlanRecord(local: PlanRecord | null, remote: PlanRecord | null): PlanRecord | null {
  if (!local) return remote;
  if (!remote) return local;
  return remote.updatedAt > local.updatedAt ? remote : local;
}

/** The days a plan runs on (0 = Sunday ... 6 = Saturday). A custom plan with no days counts as every day. */
export function planDays(plan: Pick<PracticePlan, "days" | "customDays">): number[] {
  if (plan.days === "weekdays") return [1, 2, 3, 4, 5];
  if (plan.days === "custom") {
    const d = cleanDays(plan.customDays);
    if (d.length) return d;
  }
  return [0, 1, 2, 3, 4, 5, 6];
}

export function minutesOf(time: string): number {
  const [h, m] = time.split(":").map(Number);
  return h * 60 + m;
}

/** "07:30" -> "7:30 AM". Fixed format (not locale-based) so the server and the browser agree. */
export function formatTime(time: string): string {
  const [h, m] = time.split(":").map(Number);
  const suffix = h >= 12 ? "PM" : "AM";
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${String(m).padStart(2, "0")} ${suffix}`;
}

function joinOr(items: string[]): string {
  if (items.length <= 1) return items.join("");
  return `${items.slice(0, -1).join(", ")} or ${items[items.length - 1]}`;
}

export function daysPhrase(plan: Pick<PracticePlan, "days" | "customDays">): string {
  const d = planDays(plan);
  if (d.length === 7) return "every day";
  if (d.length === 5 && plan.days === "weekdays") return "on weekdays";
  return `on ${joinOr(DAY_ORDER.filter((n) => d.includes(n)).map((n) => DAY_SHORT[n]))}`;
}

/** The plan read back as an if-then sentence. */
export function planSentence(plan: PracticePlan): string {
  const d = planDays(plan);
  const when = d.length === 7 ? `If it's ${formatTime(plan.time)}` : `If it's ${formatTime(plan.time)} ${daysPhrase(plan)}`;
  return plan.anchor
    ? `${when}, then after I ${plan.anchor}, I'll do one lesson.`
    : `${when}, then I'll do one lesson.`;
}

/** The short line for the home page. */
export function nudgeText(plan: PracticePlan): string {
  return plan.anchor
    ? `Your plan: after I ${plan.anchor}, one lesson`
    : `Your plan: at ${formatTime(plan.time)}, one lesson`;
}

/** Minutes before the planned time that the home line starts to show, and after which it stops. */
export const NUDGE_BEFORE_MIN = 60;
export const NUDGE_AFTER_MIN = 180;

/** True on a practice day within the window around the planned time. `now` is the device's local clock. */
export function isNudgeTime(plan: PracticePlan, now: Date): boolean {
  if (!planDays(plan).includes(now.getDay())) return false;
  const at = minutesOf(plan.time);
  const cur = now.getHours() * 60 + now.getMinutes();
  return cur >= at - NUDGE_BEFORE_MIN && cur <= at + NUDGE_AFTER_MIN;
}

// --- the editable draft the form works on --------------------------------------------------------

export interface PlanDraft {
  preset: PresetId | null;
  time: string;
  days: DaysMode;
  customDays: number[];
  anchor: string;
}

export const EMPTY_DRAFT: PlanDraft = { preset: null, time: "", days: "everyday", customDays: [], anchor: "" };

export function draftFromPlan(plan: PracticePlan | null): PlanDraft {
  if (!plan) return EMPTY_DRAFT;
  return { preset: plan.preset, time: plan.time, days: plan.days, customDays: [...plan.customDays], anchor: plan.anchor };
}

/** Whether the draft has what a plan needs: a time, and at least one day. */
export function isDraftComplete(d: PlanDraft): boolean {
  if (!d.preset || !isValidTime(d.time)) return false;
  return d.days !== "custom" || d.customDays.length > 0;
}

/** Build the plan from a draft, keeping the id of the plan it replaces so the calendar event updates in place. */
export function planFromDraft(d: PlanDraft, previous?: PracticePlan | null): PracticePlan | null {
  if (!isDraftComplete(d) || !d.preset) return null;
  return {
    id: previous?.id ?? newPlanId(),
    preset: d.preset,
    time: d.time,
    days: d.days,
    customDays: d.days === "custom" ? cleanDays(d.customDays) : [],
    anchor: cleanAnchor(d.anchor),
  };
}
