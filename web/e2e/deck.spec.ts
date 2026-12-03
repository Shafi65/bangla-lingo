import fs from "node:fs";
import JSZip from "jszip";
import initSqlJs from "sql.js";
import { expect, test } from "@playwright/test";

// "Download as flashcards" on My words: a real .apkg built in the browser from the learner's words.

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("banglalingo.onboarding.v1", JSON.stringify({ version: 1, completed: true, skipped: true }));
    const completed: Record<string, unknown> = {};
    for (const id of ["u01-l01", "u01-l02", "u01-l03"]) completed[id] = { completedAt: "2026-11-20T10:00:00.000Z", bestAccuracy: 0.9, timesCompleted: 1 };
    localStorage.setItem("banglalingo.progress.v1", JSON.stringify({ version: 1, xp: 30, streak: 1, lastActiveDate: "2026-11-20", completed, daily: {}, settings: {} }));
  });
});

test("downloads the learner's words as a flashcard deck with audio and the Bengali font", async ({ page }) => {
  await page.goto("/words");
  const summary = page.locator("h1 + p");
  await expect(summary).toContainText(/\d+ words/);
  const total = Number((await summary.textContent())!.match(/(\d+) words/)![1]);

  await page.getByText("Download as flashcards").click();
  await expect(page.getByLabel(/Include audio/)).toBeChecked();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator("details").screenshot({ path: "node_modules/.cache/deck-panel.png" });
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Download deck" }).click()]);
  expect(download.suggestedFilename()).toBe("banglalingo-my-words.apkg");
  await expect(page.getByRole("status").filter({ hasText: "Saved banglalingo-my-words.apkg" })).toContainText(`${total} words`);

  const zip = await JSZip.loadAsync(fs.readFileSync((await download.path())!));
  const media = Object.values(JSON.parse(await zip.file("media")!.async("string")) as Record<string, string>);
  expect(media).toEqual(expect.arrayContaining(["_NotoSansBengali-400.woff", "_NotoSansBengali-700.woff"]));
  const clips = media.filter((m) => m.endsWith(".mp3"));
  expect(clips.length).toBeGreaterThan(0);

  const SQL = await initSqlJs();
  const db = new SQL.Database(await zip.file("collection.anki2")!.async("uint8array"));
  const notes = db.exec("select flds from notes")[0].values.map((r) => String(r[0]).split("\x1f"));
  expect(notes).toHaveLength(total);
  expect(notes.every((f) => /[ঀ-৿]/.test(f[0]) && f[1] && f[2])).toBe(true); // Bengali, romanization, English
  expect(notes.filter((f) => f[3].startsWith("[sound:"))).toHaveLength(clips.length);
  expect(db.exec("select count(*) from cards")[0].values[0][0]).toBe(total * 2);
  db.close();
});

test("can leave the audio out for a small file", async ({ page }) => {
  await page.goto("/words");
  await page.getByText("Download as flashcards").click();
  await page.getByLabel(/Include audio/).uncheck();
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Download deck" }).click()]);
  const zip = await JSZip.loadAsync(fs.readFileSync((await download.path())!));
  const media = Object.values(JSON.parse(await zip.file("media")!.async("string")) as Record<string, string>);
  expect(media.filter((m) => m.endsWith(".mp3"))).toEqual([]);
  expect(fs.statSync((await download.path())!).size).toBeLessThan(250_000);
});
