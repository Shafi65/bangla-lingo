import fs from "node:fs";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";

const PROGRESS_KEY = "banglalingo.progress.v1";
const PLACEMENT_KEY = "banglalingo.placement.v1";

interface Item {
  id: string;
  exercise: { options: string[]; answer: number };
}
const bank = JSON.parse(
  fs.readFileSync(path.resolve(process.cwd(), "..", "content", "placement", "items.json"), "utf8"),
) as { items: Item[] };
const byId = new Map(bank.items.map((i) => [i.id, i]));

interface Probe {
  passages: { id: string; kind: string; lines: { bn: string }[]; questions: { id: string; options: string[]; answer: number }[] }[];
  vocab: { id: string; fake?: boolean; check?: { options: string[]; answer: number } }[];
}
const probe = JSON.parse(
  fs.readFileSync(path.resolve(process.cwd(), "..", "content", "placement", "reading-probe.json"), "utf8"),
) as Probe;
const words = (kind: string) =>
  probe.passages
    .find((p) => p.kind === kind)!
    .lines.reduce((n, l) => n + l.bn.replace(/[।?!,.;:]/g, " ").split(/\s+/).filter(Boolean).length, 0);

async function startTest(page: Page, home?: string, reads = "Yes") {
  await page.goto("/placement");
  await expect(page.getByRole("heading", { level: 1, name: "Find where you start" })).toBeVisible();
  await page.getByRole("button", { name: "Begin" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "A little about you" })).toBeFocused();
  if (home) await page.getByRole("group", { name: "Do you hear or speak Bengali at home?" }).getByText(home, { exact: true }).click();
  const readGroup = page.getByRole("group", { name: "Can you read Bengali script?" });
  await readGroup.getByText(reads, { exact: true }).click();
  await expect(readGroup.getByRole("radio", { name: reads })).toBeChecked();
  await page.getByRole("button", { name: "Start the test" }).click();
}

/** Answer until the results screen or the reading check; returns how many questions were shown. */
async function answerAll(page: Page, right: boolean): Promise<number> {
  let n = 0;
  const results = page.getByRole("heading", { level: 1, name: /^Start / });
  const reader = page.locator("[data-reader-step]");
  for (; n < 40; n++) {
    const q = page.locator("[data-item-id]");
    await expect(q.or(results).or(reader).first()).toBeVisible();
    if ((await results.isVisible()) || (await reader.isVisible())) break;
    const id = await q.getAttribute("data-item-id");
    // No right/wrong feedback in test mode: Next is the only way on.
    await expect(page.getByRole("button", { name: "Next", exact: true })).toBeDisabled();
    if (right) {
      const item = byId.get(id!)!;
      const want = item.exercise.options[item.exercise.answer];
      await q.getByRole("group", { name: "Answer options" }).getByRole("button", { name: want, exact: true }).click();
      await page.getByRole("button", { name: "Next", exact: true }).click();
    } else {
      await page.getByRole("button", { name: "I don't know" }).click();
    }
    await expect(page.locator(`[data-item-id="${id}"]`)).toHaveCount(0);
  }
  return n;
}

/**
 * Go through the reading check: read each passage for `seconds` of (fake) clock time, answer its
 * questions right, answer the words honestly (know the real ones, not the made-up ones) and pass
 * the meaning checks.
 */
async function readingCheck(page: Page, seconds: { everyday: number; formal: number }) {
  const step = page.locator("[data-reader-step]");
  const results = page.getByRole("heading", { level: 1, name: /^Start / });
  await expect(page.getByRole("heading", { name: "Now a short reading check" })).toBeFocused();
  for (let n = 0; n < 60; n++) {
    await expect(step.or(results).first()).toBeVisible();
    if (await results.isVisible()) return;
    const kind = await step.getAttribute("data-reader-step");
    const id = (await step.getAttribute("data-reader-item"))!;
    if (kind === "read") {
      const p = probe.passages.find((x) => x.id === id)!;
      await page.getByRole("button", { name: "Start reading" }).click();
      await expect(page.locator(`[data-passage="${p.kind}"]`)).toBeVisible();
      await page.clock.runFor(seconds[p.kind as "everyday" | "formal"] * 1000);
      await page.getByRole("button", { name: "Done reading" }).click();
      // the text is hidden for the questions
      await expect(page.locator("[data-passage]")).toHaveCount(0);
    } else if (kind === "question" || kind === "check") {
      const q =
        kind === "question"
          ? probe.passages.flatMap((p) => p.questions).find((x) => x.id === id)!
          : probe.vocab.find((v) => v.id === id)!.check!;
      await expect(page.getByRole("button", { name: "Next", exact: true })).toBeDisabled();
      await step.getByRole("group", { name: "Answer options" }).getByRole("button", { name: q.options[q.answer], exact: true }).click();
      await page.getByRole("button", { name: "Next", exact: true }).click();
    } else {
      const v = probe.vocab.find((x) => x.id === id)!;
      await page.getByRole("button", { name: v.fake ? "Don't know" : "I know this", exact: true }).click();
    }
    await expect(page.locator(`[data-reader-item="${id}"][data-reader-step="${kind}"]`)).toHaveCount(0);
  }
}

test("all correct places the learner in the intermediate track and marks the earlier lessons done", async ({ page }) => {
  await page.clock.install();
  await startTest(page);
  const shown = await answerAll(page, true);
  expect(shown).toBe(16); // perfect warm-up + top block ends the test early
  // Strong listening brings the reading check; a fluent read with every formal word known keeps the intermediate result.
  await readingCheck(page, { everyday: 30, formal: 30 });
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Start at Intermediate: Bridge");
  await expect(page.getByText("You start here")).toBeVisible();
  await expect(page.getByText("16 of 16 right")).toHaveCount(0); // scores are per skill
  await expect(page.getByRole("region", { name: "How each skill went" }).getByText(/of \d+ right/)).toHaveCount(3);
  const check = page.locator("[data-reading-check]");
  await expect(check.getByText(/^\d+ words a minute/)).toHaveCount(2);
  await expect(check.getByText("About 100% known")).toBeVisible();
  await expect(page.getByRole("button", { name: /^Main path instead/ })).toHaveCount(0);

  await page.getByRole("button", { name: "Start at Intermediate: Bridge" }).click();
  await expect(page).toHaveURL(/\/lesson\/i00-l01$/);
  const stored = await page.evaluate(
    ([p, k]) => ({ progress: JSON.parse(localStorage.getItem(p) ?? "{}"), placement: JSON.parse(localStorage.getItem(k) ?? "{}") }),
    [PROGRESS_KEY, PLACEMENT_KEY],
  );
  const done = Object.keys(stored.progress.completed ?? {});
  expect(done).toContain("u01-l01");
  expect(done).toContain("s01-l01");
  expect(done).toContain("u11-l01");
  expect(done.some((id) => id.startsWith("i00"))).toBe(false);
  expect(stored.progress.xp).toBe(0);
  expect(stored.progress.streak).toBe(0);
  expect(stored.progress.lastActiveDate).toBeNull();
  expect(stored.progress.daily ?? {}).toEqual({});
  expect(stored.progress.completed["u01-l01"]).toMatchObject({ placed: true, bestAccuracy: 0, timesCompleted: 0 });
  expect(stored.placement).toMatchObject({ version: 1, accepted: true, route: "intermediate", startLessonId: "i00-l01" });
  // 30 s of clock time per passage (plus a little real time between steps)
  const near = (got: number, want: number) => expect(Math.abs(got - want), `${got} vs ${want}`).toBeLessThanOrEqual(want * 0.1);
  near(stored.placement.reader.everydayWpm, words("everyday") * 2);
  near(stored.placement.reader.formalWpm, words("formal") * 2);
  expect(stored.placement.reader.vocabScore).toBe(1);

  // The map now recommends the placed lesson.
  await page.goto("/");
  await expect(page).toHaveURL(/\/$/);
});

test("heritage listener who reads formal text slowly is sent to the Reading track, with the main path offered", async ({ page }) => {
  await page.clock.install();
  await startTest(page, "Every day", "Slowly");
  expect(await answerAll(page, true)).toBe(16);
  await readingCheck(page, { everyday: 30, formal: 120 }); // formal notice at about 34 words a minute
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Start at Reading 1: Signs and notices");
  await expect(page.getByText(/^You understand spoken Bengali well; reading speed/)).toBeVisible();
  const check = page.locator("[data-reading-check]");
  await expect(check.getByText(/^\d+ words a minute/)).toHaveCount(2);
  await expect(page.getByText("Reading track", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Main path instead: start at Intermediate: Bridge" })).toBeVisible();

  await page.getByRole("button", { name: "Start at Reading 1" }).click();
  await expect(page).toHaveURL(/\/lesson\/r01-l01$/);
  const stored = await page.evaluate(
    ([p, k]) => ({ progress: JSON.parse(localStorage.getItem(p) ?? "{}"), placement: JSON.parse(localStorage.getItem(k) ?? "{}") }),
    [PROGRESS_KEY, PLACEMENT_KEY],
  );
  const done = Object.keys(stored.progress.completed ?? {});
  expect(done).toContain("u01-l01"); // earlier main-track lessons are still marked, as the main path would
  expect(done.some((id) => id.startsWith("r01") || id.startsWith("i00"))).toBe(false);
  expect(stored.placement).toMatchObject({ accepted: true, route: "heritage-reader", startLessonId: "r01-l01" });
  expect(stored.placement.reader.formalWpm).toBeGreaterThan(words("formal") / 2 - 4);
  expect(stored.placement.reader.formalWpm).toBeLessThanOrEqual(Math.round(words("formal") / 2));
});

test("the main path stays one tap away from the Reading-track result", async ({ page }) => {
  await page.clock.install();
  await startTest(page, "Every day", "Slowly");
  await answerAll(page, true);
  await readingCheck(page, { everyday: 30, formal: 120 });
  await page.getByRole("button", { name: "Main path instead: start at Intermediate: Bridge" }).click();
  await expect(page).toHaveURL(/\/lesson\/i00-l01$/);
  const placement = await page.evaluate((k) => JSON.parse(localStorage.getItem(k) ?? "{}"), PLACEMENT_KEY);
  expect(placement).toMatchObject({ accepted: true, route: "intermediate", startLessonId: "i00-l01" });
});

test("all wrong stops early and places the learner at the start", async ({ page }) => {
  await startTest(page);
  const shown = await answerAll(page, false);
  expect(shown).toBe(7);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Start at Unit 1: Basics");
  await expect(page.getByRole("link", { name: "Start from the beginning instead" })).toHaveCount(0);
  await page.getByRole("button", { name: "Start at Unit 1" }).click();
  await expect(page).toHaveURL(/\/lesson\/u01-l01$/);
  const completed = await page.evaluate((p) => JSON.parse(localStorage.getItem(p) ?? "{}").completed ?? {}, PROGRESS_KEY);
  expect(Object.keys(completed)).toHaveLength(0);
});

test("stopping early gives a partial result; the intro links to the test", async ({ page }) => {
  await startTest(page);
  await page.getByRole("button", { name: "I don't know" }).click();
  await page.getByRole("button", { name: "Stop test" }).click();
  await page.getByRole("button", { name: "Stop now" }).click();
  await expect(page.getByText(/based on 1 answer\./)).toBeVisible();

  await page.goto("/welcome");
  await page.getByRole("button", { name: "Get started" }).click();
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByText("I know some already").click();
  await page.getByRole("link", { name: "Take the placement test" }).click();
  await expect(page).toHaveURL(/\/placement$/);
});
