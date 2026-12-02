"use client";

import { useId, useState } from "react";
import {
  EMPTY_DRAFT,
  draftFromPlan,
  isDraftComplete,
  planFromDraft,
  planSentence,
  removePlan,
  usePlan,
  writePlan,
  type PlanDraft,
} from "@/lib/plan";
import { AddToCalendar } from "./AddToCalendar";
import { PlanForm } from "./PlanForm";

/** Settings: view, edit or remove the practice plan, and re-download its calendar file. */
export function PracticePlanSection() {
  const plan = usePlan();
  const hId = useId();
  const [draft, setDraft] = useState<PlanDraft | null>(null);
  const [removed, setRemoved] = useState(false);
  const editing = draft !== null;

  return (
    <section id="plan" aria-labelledby={hId} className="scroll-mt-[calc(var(--header-h)+1rem)] card p-5">
      <h2 id={hId} className="text-xl font-black">
        Practice plan
      </h2>
      <p className="mt-0.5 mb-4 text-sm font-semibold text-muted">
        Decide when you will practise and it is much easier to keep going. Stays on this device, and in your account if
        you sign in.
      </p>

      {editing ? (
        <div className="flex flex-col gap-5">
          <PlanForm draft={draft} onChange={setDraft} />
          <div className="flex flex-col gap-2 sm:flex-row">
            <button type="button" className="btn btn-ghost flex-1" onClick={() => setDraft(null)}>
              Cancel
            </button>
            <button
              type="button"
              className="btn btn-primary flex-1"
              disabled={!isDraftComplete(draft)}
              onClick={() => {
                const next = planFromDraft(draft, plan);
                if (next) writePlan(next);
                setRemoved(false);
                setDraft(null);
              }}
            >
              Save plan
            </button>
          </div>
        </div>
      ) : plan ? (
        <div className="flex flex-col gap-3">
          <p data-testid="plan-sentence" className="rounded-2xl bg-sunk px-4 py-3 font-bold text-ink">
            {planSentence(plan)}
          </p>
          <AddToCalendar plan={plan} />
          <div className="grid grid-cols-2 gap-3">
            <button type="button" className="btn btn-ghost" onClick={() => setDraft(draftFromPlan(plan))}>
              Edit plan
            </button>
            <button
              type="button"
              className="btn btn-ghost text-accent-dark"
              onClick={() => {
                removePlan();
                setRemoved(true);
              }}
            >
              Remove plan
            </button>
          </div>
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          {removed && (
            <p role="status" className="font-bold text-brand-dark">
              Plan removed.
            </p>
          )}
          <button type="button" className="btn btn-primary w-full" onClick={() => setDraft(EMPTY_DRAFT)}>
            Make a practice plan
          </button>
        </div>
      )}
    </section>
  );
}
