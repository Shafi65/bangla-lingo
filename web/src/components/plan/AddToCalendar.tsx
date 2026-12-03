"use client";

import { useState } from "react";
import { downloadPlanCalendar, type PracticePlan } from "@/lib/plan";

/** Downloads the plan as a calendar file (made on this device). */
export function AddToCalendar({ plan, className = "btn btn-ghost w-full" }: { plan: PracticePlan; className?: string }) {
  const [done, setDone] = useState(false);
  return (
    <>
      <button
        type="button"
        className={className}
        onClick={() => {
          downloadPlanCalendar(plan);
          setDone(true);
        }}
      >
        Add to calendar
      </button>
      <span role="status" className={done ? "text-sm font-semibold text-muted" : "sr-only"}>
        {done ? "Calendar file saved. Open it to add the reminder to your calendar app." : ""}
      </span>
    </>
  );
}
