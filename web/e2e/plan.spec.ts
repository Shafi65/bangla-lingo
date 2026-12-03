import fs from "node:fs";
import { expect, test, type Download, type Page } from "@playwright/test";

const PLAN_KEY = "banglalingo.plan.v1";
const ONBOARDING_KEY = "banglalingo.onboarding.v1";
const SHOTS = "/tmp/feat/plan";

/** Unfold RFC 5545 line folding and split into content lines. */
const icsLines = (s: string) => s.replace(/\r\n /g, "").split("\r\n").filter(Boolean);

async function readDownload(d: Download): Promise<string> {
  const path = await d.path();
  return fs.readFileSync(path, "utf8");
}

async function download(page: Page): Promise<{ name: string; text: string }> {
  const [d] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Add to calendar" }).click()]);
  return { name: d.suggestedFilename(), text: await readDownload(d) };
}

test("onboarding with a plan: if-then card, .ics download, then edit and remove it in Settings", async ({ page }) => {
  fs.mkdirSync(SHOTS, { recursive: true });
  await page.setViewportSize({ width: 390, height: 844 });
  // Record the MIME type of every Blob handed to a download link.
  await page.addInitScript(() => {
    const w = window as unknown as { __blobTypes: string[] };
    w.__blobTypes = [];
    const orig = URL.createObjectURL.bind(URL);
    URL.createObjectURL = (o: Blob | MediaSource) => {
      if (o instanceof Blob) w.__blobTypes.push(o.type);
      return orig(o);
    };
  });

  await page.goto("/welcome");
  await page.getByRole("button", { name: "Get started" }).click();
  await page.getByRole("button", { name: "Continue" }).click(); // why: optional
  await page.getByText("I'm new to Bengali").click();
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByRole("button", { name: "Continue" }).click(); // pace

  // The new optional step, after the goal step.
  await expect(page.getByRole("heading", { name: "When will you practise?" })).toBeFocused();
  await expect(page.getByRole("button", { name: "Skip for now" })).toBeVisible();
  await page.getByText("Morning tea", { exact: true }).click();
  await expect(page.getByLabel("Reminder time")).toHaveValue("07:30");
  await page.getByText("Weekdays", { exact: true }).click();
  await page.getByLabel(/After I \(optional\)/).fill("have my tea, with toast");
  await page.screenshot({ path: `${SHOTS}/when-step-390.png`, fullPage: true });
  await page.getByRole("button", { name: "Continue" }).click();

  // Final card reads the plan back as an if-then sentence.
  await expect(page.getByRole("heading", { name: /all set/i })).toBeVisible();
  await expect(page.getByTestId("plan-sentence")).toHaveText(
    "If it's 7:30 AM on weekdays, then after I have my tea, with toast, I'll do one lesson.",
  );

  const first = await download(page);
  expect(first.name).toBe("banglalingo-practice.ics");
  expect(await page.evaluate(() => (window as unknown as { __blobTypes: string[] }).__blobTypes)).toEqual(["text/calendar;charset=utf-8"]);
  const l1 = icsLines(first.text);
  expect(first.text.endsWith("\r\n")).toBe(true);
  expect(l1).toContain("RRULE:FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR");
  expect(l1.find((x) => x.startsWith("DTSTART:"))).toMatch(/^DTSTART:\d{8}T073000$/);
  expect(l1.find((x) => x.startsWith("DTEND:"))).toMatch(/^DTEND:\d{8}T074000$/);
  expect(l1).toContain("TRIGGER:PT0S");
  expect(l1).toContain(`URL:${new URL(page.url()).origin}/`);
  expect(l1.find((x) => x.startsWith("DESCRIPTION:If it"))).toContain("have my tea\\, with toast");
  for (const phys of first.text.split("\r\n")) expect(Buffer.byteLength(phys)).toBeLessThanOrEqual(75);
  const uid = l1.find((x) => x.startsWith("UID:"))!;
  expect(uid).toMatch(/^UID:[\w-]+@banglalingo$/);

  const stored = await page.evaluate((k) => JSON.parse(localStorage.getItem(k) ?? "{}"), PLAN_KEY);
  expect(stored).toMatchObject({ version: 1, plan: { time: "07:30", days: "weekdays", anchor: "have my tea, with toast" } });

  // Settings: view, edit, re-download, remove.
  await page.goto("/settings");
  const section = page.getByRole("region", { name: "Practice plan" });
  await expect(section.getByTestId("plan-sentence")).toContainText("If it's 7:30 AM on weekdays");
  await section.getByRole("button", { name: "Edit plan" }).click();
  await section.getByText("Pick days", { exact: true }).click();
  await expect(section.getByRole("button", { name: "Save plan" })).toBeDisabled();
  await section.getByLabel("Monday").check({ force: true });
  await section.getByLabel("Wednesday").check({ force: true });
  await section.getByText("Before bed", { exact: true }).click();
  await expect(section.getByLabel("Reminder time")).toHaveValue("21:30");
  await section.getByLabel("Reminder time").fill("22:15");
  await section.getByLabel(/After I \(optional\)/).fill("brush my teeth");
  await section.getByRole("button", { name: "Save plan" }).click();
  await expect(section.getByTestId("plan-sentence")).toHaveText(
    "If it's 10:15 PM on Mon or Wed, then after I brush my teeth, I'll do one lesson.",
  );
  await section.scrollIntoViewIfNeeded();
  await section.screenshot({ path: `${SHOTS}/settings-plan-390.png` });

  const second = await download(page);
  const l2 = icsLines(second.text);
  expect(l2).toContain("RRULE:FREQ=WEEKLY;BYDAY=MO,WE");
  expect(l2.find((x) => x.startsWith("DTSTART:"))).toMatch(/T221500$/);
  expect(l2.find((x) => x.startsWith("UID:"))).toBe(uid); // same event: re-importing updates it

  await section.getByRole("button", { name: "Remove plan" }).click();
  await expect(section.getByRole("button", { name: "Make a practice plan" })).toBeVisible();
  await expect(section.getByRole("button", { name: "Add to calendar" })).toHaveCount(0);
  const removed = await page.evaluate((k) => JSON.parse(localStorage.getItem(k) ?? "{}"), PLAN_KEY);
  expect(removed.plan).toBeNull();
});

test("the plan step can be skipped and leaves no plan", async ({ page }) => {
  await page.goto("/welcome");
  await page.getByRole("button", { name: "Get started" }).click();
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByText("I'm new to Bengali").click();
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByRole("heading", { name: "When will you practise?" })).toBeVisible();
  await page.getByRole("button", { name: "Skip for now" }).click();
  await expect(page.getByRole("heading", { name: /all set/i })).toBeVisible();
  await expect(page.getByTestId("plan-sentence")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Add to calendar" })).toHaveCount(0);
  expect(await page.evaluate((k) => localStorage.getItem(k), PLAN_KEY)).toBeNull();
});

test("home shows a dismissible line on a practice day near the planned time", async ({ page }) => {
  await page.addInitScript(
    ([plan, onb]) => {
      localStorage.setItem(plan[0], plan[1]);
      localStorage.setItem(onb[0], onb[1]);
    },
    [
      [
        PLAN_KEY,
        JSON.stringify({
          version: 1,
          updatedAt: 1,
          plan: { id: "e2e-plan", preset: "tea", time: "07:30", days: "weekdays", customDays: [], anchor: "have my tea" },
        }),
      ],
      [ONBOARDING_KEY, JSON.stringify({ version: 1, completed: true, skipped: true })],
    ],
  );

  // Saturday 5 Dec 2026, 07:40: not a practice day.
  await page.clock.install({ time: new Date(2026, 11, 5, 7, 40) });
  await page.goto("/");
  await expect(page.getByRole("link", { name: /start the first lesson/i })).toBeVisible();
  await expect(page.getByTestId("plan-nudge")).toHaveCount(0);

  // Wednesday 2 Dec 2026, 07:40: on the day and near the time.
  await page.clock.setSystemTime(new Date(2026, 11, 2, 7, 40));
  await page.reload();
  const nudge = page.getByTestId("plan-nudge");
  await expect(nudge).toHaveText(/Your plan: after I have my tea, one lesson/);
  await page.getByRole("button", { name: "Dismiss plan reminder" }).click();
  await expect(nudge).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole("link", { name: /start the first lesson/i })).toBeVisible();
  await expect(nudge).toHaveCount(0);

  // Far from the planned time it stays quiet.
  await page.evaluate(() => localStorage.removeItem("banglalingo.plan.dismissed.v1"));
  await page.clock.setSystemTime(new Date(2026, 11, 2, 15, 0));
  await page.reload();
  await expect(page.getByRole("link", { name: /start the first lesson/i })).toBeVisible();
  await expect(nudge).toHaveCount(0);
});
