// The home-page line's "dismissed today" flag: one local day key, on this device only.
export const PLAN_DISMISS_KEY = "banglalingo.plan.dismissed.v1";

export function readDismissedDay(): string | null {
  try {
    return window.localStorage.getItem(PLAN_DISMISS_KEY);
  } catch {
    return null;
  }
}

export function dismissDay(dayKey: string): void {
  try {
    window.localStorage.setItem(PLAN_DISMISS_KEY, dayKey);
  } catch {
    // storage blocked: the line comes back on reload, which is fine
  }
}
