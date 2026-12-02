"use client";
import { useMemo, useSyncExternalStore } from "react";
import type { PracticePlan } from "./model";
import { parsePlanRecord, readPlanRaw, subscribePlan } from "./storage";

/** Reactive plan; null on the server, on first render, or when there is none. */
export function usePlan(): PracticePlan | null {
  const raw = useSyncExternalStore(subscribePlan, readPlanRaw, () => null);
  return useMemo(() => parsePlanRecord(raw)?.plan ?? null, [raw]);
}
