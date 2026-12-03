// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  PLAN_KEY,
  cleanAnchor,
  draftFromPlan,
  isDraftComplete,
  isNudgeTime,
  mergePlanRecord,
  nudgeText,
  planFromDraft,
  planSentence,
  readPlan,
  readPlanRecord,
  removePlan,
  sanitizePlan,
  subscribePlan,
  writePlan,
  EMPTY_DRAFT,
  type PlanRecord,
  type PracticePlan,
} from "@/lib/plan";

const plan = (over: Partial<PracticePlan> = {}): PracticePlan => ({
  id: "p1",
  preset: "tea",
  time: "07:30",
  days: "everyday",
  customDays: [],
  anchor: "have my tea",
  ...over,
});

beforeEach(() => window.localStorage.clear());

describe("plan store", () => {
  it("round-trips a plan under banglalingo.plan.v1 and notifies subscribers", () => {
    expect(PLAN_KEY).toBe("banglalingo.plan.v1");
    expect(readPlan()).toBeNull();
    const cb = vi.fn();
    const off = subscribePlan(cb);
    expect(writePlan(plan(), 1000)).toBe(true);
    expect(cb).toHaveBeenCalledTimes(1);
    expect(readPlan()).toEqual(plan());
    expect(JSON.parse(window.localStorage.getItem(PLAN_KEY)!)).toMatchObject({ version: 1, updatedAt: 1000 });
    off();
  });

  it("removing keeps a stamped tombstone and reads as no plan", () => {
    writePlan(plan(), 1000);
    removePlan(2000);
    expect(readPlan()).toBeNull();
    expect(readPlanRecord()).toEqual({ version: 1, updatedAt: 2000, plan: null });
  });

  it("treats malformed storage as absent", () => {
    for (const bad of ["not json", "{}", '{"version":2}', '{"version":1,"updatedAt":1,"plan":{"id":"x","time":"25:99"}}']) {
      window.localStorage.setItem(PLAN_KEY, bad);
      expect(readPlan()).toBeNull();
    }
  });

  it("survives storage that throws", () => {
    const set = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("quota");
    });
    const get = vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    expect(writePlan(plan())).toBe(false);
    expect(readPlan()).toBeNull();
    set.mockRestore();
    get.mockRestore();
  });

  it("sanitizes untrusted plans", () => {
    const p = sanitizePlan({ id: "a-b_1", preset: "nope", time: "06:05", days: "custom", customDays: [1, 1, 9, "x", 0], anchor: "  After I  walk the dog. " });
    expect(p).toEqual({ id: "a-b_1", preset: "custom", time: "06:05", days: "custom", customDays: [0, 1], anchor: "walk the dog" });
    expect(sanitizePlan({ id: "bad id!", time: "06:05" })).toBeNull();
    expect(sanitizePlan(null)).toBeNull();
  });
});

describe("last writer wins", () => {
  const rec = (updatedAt: number, p: PracticePlan | null): PlanRecord => ({ version: 1, updatedAt, plan: p });
  it("takes the newer record, a removal included", () => {
    const old = rec(1, plan({ time: "07:00" }));
    const fresh = rec(5, plan({ time: "08:00" }));
    expect(mergePlanRecord(old, fresh)).toBe(fresh);
    expect(mergePlanRecord(fresh, old)).toBe(fresh);
    expect(mergePlanRecord(old, rec(9, null))?.plan).toBeNull();
    expect(mergePlanRecord(rec(9, null), old)?.plan).toBeNull();
    expect(mergePlanRecord(null, old)).toBe(old);
    expect(mergePlanRecord(old, null)).toBe(old);
    expect(mergePlanRecord(null, null)).toBeNull();
  });
  it("keeps the local record on a tie", () => {
    const a = rec(3, plan({ time: "07:00" }));
    expect(mergePlanRecord(a, rec(3, plan({ time: "09:00" })))).toBe(a);
  });
});

describe("drafts and wording", () => {
  it("needs a time and, for custom days, at least one day", () => {
    expect(isDraftComplete(EMPTY_DRAFT)).toBe(false);
    expect(isDraftComplete({ ...EMPTY_DRAFT, preset: "lunch", time: "12:30" })).toBe(true);
    expect(isDraftComplete({ ...EMPTY_DRAFT, preset: "lunch", time: "12:30", days: "custom" })).toBe(false);
    expect(isDraftComplete({ ...EMPTY_DRAFT, preset: "lunch", time: "", days: "everyday" })).toBe(false);
  });
  it("keeps the id when editing", () => {
    const d = { ...draftFromPlan(plan()), time: "08:15" };
    expect(planFromDraft(d, plan())).toMatchObject({ id: "p1", time: "08:15" });
    expect(planFromDraft({ ...d, anchor: "  after I stretch!  " }, null)?.anchor).toBe("stretch");
    expect(planFromDraft(d, null)?.id).not.toBe("p1");
  });
  it("cleans anchors", () => {
    expect(cleanAnchor("After I  have\n my tea.")).toBe("have my tea");
    expect(Array.from(cleanAnchor("ক".repeat(100))).length).toBe(60);
  });
  it("reads the plan back as an if-then sentence", () => {
    expect(planSentence(plan())).toBe("If it's 7:30 AM, then after I have my tea, I'll do one lesson.");
    expect(planSentence(plan({ days: "weekdays", time: "18:05", anchor: "" }))).toBe(
      "If it's 6:05 PM on weekdays, then I'll do one lesson.",
    );
    expect(planSentence(plan({ days: "custom", customDays: [5, 1, 3], time: "00:00" }))).toBe(
      "If it's 12:00 AM on Mon, Wed or Fri, then after I have my tea, I'll do one lesson.",
    );
    expect(nudgeText(plan())).toBe("Your plan: after I have my tea, one lesson");
    expect(nudgeText(plan({ anchor: "" }))).toBe("Your plan: at 7:30 AM, one lesson");
  });
});

describe("home line timing", () => {
  const wed = (h: number, m: number) => new Date(2026, 11, 2, h, m); // a Wednesday
  it("shows from an hour before to three hours after, on practice days only", () => {
    const p = plan({ time: "12:00", days: "weekdays" });
    expect(isNudgeTime(p, wed(10, 59))).toBe(false);
    expect(isNudgeTime(p, wed(11, 0))).toBe(true);
    expect(isNudgeTime(p, wed(15, 0))).toBe(true);
    expect(isNudgeTime(p, wed(15, 1))).toBe(false);
    expect(isNudgeTime(plan({ time: "12:00", days: "custom", customDays: [1, 5] }), wed(12, 0))).toBe(false);
  });
});
