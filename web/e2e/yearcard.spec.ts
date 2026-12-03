import { expect, test } from "@playwright/test";

// December's "My Bangla year" card on the profile page.

async function seed(page: import("@playwright/test").Page, now: Date) {
  await page.clock.setFixedTime(now);
  const iso = new Date(now.getTime() - 3 * 86_400_000).toISOString();
  await page.addInitScript((completedAt) => {
    localStorage.setItem("banglalingo.onboarding.v1", JSON.stringify({ version: 1, completed: true, skipped: true }));
    localStorage.setItem(
      "banglalingo.progress.v1",
      JSON.stringify({ version: 1, xp: 120, streak: 4, lastActiveDate: completedAt.slice(0, 10), completed: { "u01-l01": { completedAt, bestAccuracy: 1, timesCompleted: 1 } }, daily: {}, settings: {} }),
    );
  }, iso);
}

test("in December the profile offers a year card to save", async ({ page }) => {
  await seed(page, new Date(2026, 11, 10, 12));
  await page.goto("/profile");
  const card = page.getByTestId("year-card");
  await expect(card.getByRole("heading", { name: "Your Bangla year 2026" })).toBeVisible();
  await card.getByRole("button", { name: "Make my card" }).click();
  const img = card.getByRole("img", { name: /My Bangla year 2026: 1 lessons?/ });
  await expect(img).toBeVisible();
  const size = await img.evaluate((el: HTMLImageElement) => [el.naturalWidth, el.naturalHeight]);
  expect(size).toEqual([1080, 1920]);
  const [download] = await Promise.all([page.waitForEvent("download"), card.getByRole("link", { name: "Save picture" }).click()]);
  expect(download.suggestedFilename()).toBe("my-bangla-year-2026.png");
});

test("outside the season there is no year card", async ({ page }) => {
  await seed(page, new Date(2026, 9, 10, 12));
  await page.goto("/profile");
  await expect(page.getByRole("heading", { name: "Your progress" })).toBeVisible();
  await expect(page.getByText("Best streak").first()).toBeVisible();
  await expect(page.getByTestId("year-card")).toHaveCount(0);
});
