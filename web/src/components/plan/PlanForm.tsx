"use client";

import { useId } from "react";
import {
  ANCHOR_MAX,
  DAY_LONG,
  DAY_ORDER,
  DAY_SHORT,
  PRESETS,
  PRESET_IDS,
  type DaysMode,
  type PlanDraft,
  type PresetId,
} from "@/lib/plan";
import { Choice } from "../onboarding/Choice";

const DAY_CHOICES: { value: DaysMode; title: string }[] = [
  { value: "everyday", title: "Every day" },
  { value: "weekdays", title: "Weekdays" },
  { value: "custom", title: "Pick days" },
];

const FIELD =
  "min-h-12 w-full rounded-2xl border-2 border-line-strong bg-surface px-4 py-2 text-lg font-bold text-ink focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus";

/** The three questions of a practice plan: a time, the days, and an optional "after I ..." anchor. */
export function PlanForm({ draft, onChange }: { draft: PlanDraft; onChange: (d: PlanDraft) => void }) {
  const uid = useId();
  const set = (patch: Partial<PlanDraft>) => onChange({ ...draft, ...patch });
  const pickPreset = (id: PresetId) => set({ preset: id, time: id === draft.preset && draft.time ? draft.time : PRESETS[id].time });
  const toggleDay = (n: number) =>
    set({ customDays: draft.customDays.includes(n) ? draft.customDays.filter((d) => d !== n) : [...draft.customDays, n] });

  return (
    <div className="flex flex-col gap-6">
      <section>
        <h2 id={`${uid}-time`} className="mb-2 font-extrabold">
          Time
        </h2>
        <div role="radiogroup" aria-labelledby={`${uid}-time`} className="grid grid-cols-2 gap-3">
          {PRESET_IDS.map((id) => (
            <Choice
              key={id}
              name={`${uid}-time`}
              value={id}
              checked={draft.preset === id}
              onSelect={(v) => pickPreset(v as PresetId)}
              title={PRESETS[id].label}
              sub={PRESETS[id].sub}
              compact
            />
          ))}
        </div>
        {draft.preset && (
          <div className="animate-rise mt-3">
            <label htmlFor={`${uid}-clock`} className="mb-1 block text-sm font-extrabold text-muted">
              Reminder time
            </label>
            <input
              id={`${uid}-clock`}
              type="time"
              required
              value={draft.time}
              onChange={(e) => set({ time: e.target.value })}
              className={FIELD}
            />
          </div>
        )}
      </section>

      <section>
        <h2 id={`${uid}-days`} className="mb-2 font-extrabold">
          Days
        </h2>
        <div role="radiogroup" aria-labelledby={`${uid}-days`} className="grid grid-cols-1 gap-3 min-[480px]:grid-cols-3">
          {DAY_CHOICES.map((c) => (
            <Choice
              key={c.value}
              name={`${uid}-days`}
              value={c.value}
              checked={draft.days === c.value}
              onSelect={(v) => set({ days: v as DaysMode })}
              title={c.title}
              compact
            />
          ))}
        </div>
        {draft.days === "custom" && (
          <fieldset className="animate-rise mt-3">
            <legend className="mb-2 text-sm font-extrabold text-muted">Choose at least one day</legend>
            <div className="grid grid-cols-7 gap-1.5">
              {DAY_ORDER.map((n) => {
                const on = draft.customDays.includes(n);
                return (
                  <label
                    key={n}
                    className={`flex min-h-12 cursor-pointer items-center justify-center rounded-xl border-2 text-sm font-extrabold has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-focus ${
                      on ? "border-brand bg-brand-light text-brand-dark" : "border-line-strong bg-surface text-muted"
                    }`}
                  >
                    <input
                      type="checkbox"
                      className="sr-only"
                      checked={on}
                      aria-label={DAY_LONG[n]}
                      onChange={() => toggleDay(n)}
                    />
                    <span aria-hidden>{DAY_SHORT[n]}</span>
                  </label>
                );
              })}
            </div>
          </fieldset>
        )}
      </section>

      <section>
        <label htmlFor={`${uid}-anchor`} className="mb-1 block font-extrabold">
          Tie it to something you already do <span className="font-semibold text-muted">(optional)</span>
        </label>
        <div className="flex items-center gap-2">
          <span className="shrink-0 font-extrabold" aria-hidden>
            After I
          </span>
          <input
            id={`${uid}-anchor`}
            type="text"
            value={draft.anchor}
            maxLength={ANCHOR_MAX}
            autoComplete="off"
            enterKeyHint="done"
            placeholder={`e.g. ${draft.preset ? PRESETS[draft.preset].hint : "have my tea"}`}
            aria-label="After I (optional), for example have my tea"
            onChange={(e) => set({ anchor: e.target.value })}
            className={FIELD}
          />
        </div>
        <p className="mt-1 text-sm font-semibold text-muted">&hellip; I&apos;ll do one lesson.</p>
      </section>
    </div>
  );
}
