import { describe, expect, it } from "vitest";
import { coachLine, effortLine } from "@/lib/coach";

const base = { accuracy: 0.85, streak: 1, streakGrew: true, mode: "lesson" as const, seed: "u1-l1" };

describe("coach lines", () => {
  it("praises effort by how the run went", () => {
    expect(effortLine({ ...base, accuracy: 1 })).toMatch(/first time|clean run/i);
    expect(effortLine({ ...base, accuracy: 0.5 })).toMatch(/hard|tough/i);
    expect(effortLine({ ...base, mode: "practice" })).toMatch(/review|practice/i);
    expect(effortLine({ ...base, streak: 4 })).toMatch(/^4 days in a row/);
  });

  it("is stable for the same run", () => {
    expect(coachLine({ ...base, reason: "travel" })).toBe(coachLine({ ...base, reason: "travel" }));
  });

  it("ends with the learner's own reason when known", () => {
    expect(coachLine({ ...base, reason: "family" })).toMatch(/family\.$/);
    expect(coachLine(base)).toBe(effortLine(base));
  });

  it("never praises talent", () => {
    for (const accuracy of [0.3, 0.8, 1]) for (const mode of ["lesson", "practice"] as const)
      for (const seed of ["a", "bb", "ccc", "dddd"])
        expect(effortLine({ ...base, accuracy, mode, seed })).not.toMatch(/smart|natural|gifted|talent/i);
  });
});
