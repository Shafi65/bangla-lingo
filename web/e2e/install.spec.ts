import { devices, expect, test, type Page } from "@playwright/test";

// The "put BanglaLingo on your home screen" card on the home page.

async function seed(page: Page, { lessons = 1, standalone = false } = {}) {
  await page.addInitScript(
    ([n, sa]) => {
      localStorage.setItem("banglalingo.onboarding.v1", JSON.stringify({ version: 1, completed: true, skipped: true }));
      const completed: Record<string, unknown> = {};
      for (let i = 1; i <= (n as number); i++) completed[`u01-l0${i}`] = { completedAt: "2026-11-20T10:00:00.000Z", bestAccuracy: 0.9, timesCompleted: 1 };
      localStorage.setItem(
        "banglalingo.progress.v1",
        JSON.stringify({ version: 1, xp: 30, streak: 1, lastActiveDate: "2026-11-20", completed, daily: {}, settings: {} }),
      );
      if (sa) Object.defineProperty(navigator, "standalone", { value: true });
    },
    [lessons, standalone] as const,
  );
}

/** Fire Chromium's install event the way the browser would, recording calls to prompt(). */
async function offerInstall(page: Page, outcome: "accepted" | "dismissed" = "accepted") {
  await page.evaluate((o) => {
    const w = window as unknown as { __prompted?: number };
    w.__prompted = 0;
    const e = Object.assign(new Event("beforeinstallprompt", { cancelable: true }), {
      prompt: async () => {
        w.__prompted = (w.__prompted ?? 0) + 1;
      },
      userChoice: Promise.resolve({ outcome: o }),
    });
    window.dispatchEvent(e);
  }, outcome);
}

const card = (page: Page) => page.getByRole("region", { name: /home screen/i });

test.describe("Chromium", () => {
  test("offers install after the first lesson, and opens the browser's dialog", async ({ page }) => {
    await seed(page);
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 2 }).first()).toBeVisible();
    await expect(card(page)).toHaveCount(0); // nothing until the browser says the app is installable
    await offerInstall(page);
    await expect(card(page)).toBeVisible();
    await card(page).getByRole("button", { name: "Install the app" }).click();
    await expect.poll(() => page.evaluate(() => (window as unknown as { __prompted: number }).__prompted)).toBe(1);
    await expect(card(page)).toHaveCount(0); // the event is used up
  });

  test("catches the install event even when it fires before the app has loaded", async ({ page }) => {
    await seed(page);
    await page.addInitScript(() => {
      document.addEventListener("DOMContentLoaded", () => {
        const e = Object.assign(new Event("beforeinstallprompt", { cancelable: true }), {
          prompt: async () => {},
          userChoice: Promise.resolve({ outcome: "accepted" }),
        });
        window.dispatchEvent(e);
      });
    });
    await page.goto("/");
    await expect(card(page)).toBeVisible();
  });

  test("Not now hides it, and it stays hidden after a reload", async ({ page }) => {
    await seed(page);
    await page.goto("/");
    await offerInstall(page);
    await card(page).getByRole("button", { name: "Not now" }).click();
    await expect(card(page)).toHaveCount(0);
    await page.reload();
    await offerInstall(page);
    await page.waitForTimeout(300);
    await expect(card(page)).toHaveCount(0);
  });

  test("waits until the learner has finished a lesson", async ({ page }) => {
    await seed(page, { lessons: 0 });
    await page.goto("/");
    await offerInstall(page);
    await page.waitForTimeout(300);
    await expect(card(page)).toHaveCount(0);
  });

  test("says thanks once installed", async ({ page }) => {
    await seed(page);
    await page.goto("/");
    await offerInstall(page);
    await expect(card(page)).toBeVisible();
    await page.evaluate(() => window.dispatchEvent(new Event("appinstalled")));
    await expect(page.getByText(/Installed\. Open BanglaLingo from your home screen/)).toBeVisible();
  });
});

// iPhone screen and user agent, but on the configured Chromium (the device preset would switch to WebKit).
const { viewport, userAgent, deviceScaleFactor, isMobile, hasTouch } = devices["iPhone 13"];
const IPHONE = { viewport, userAgent, deviceScaleFactor, isMobile, hasTouch };

test.describe("iPhone", () => {
  test.use(IPHONE);

  test("shows the Add to Home Screen steps in Safari", async ({ page }) => {
    await seed(page);
    await page.goto("/");
    await expect(card(page)).toBeVisible();
    await expect(card(page).getByText("Add to Home Screen")).toBeVisible();
    await expect(card(page).getByRole("button", { name: "Install the app" })).toHaveCount(0);
    await page.screenshot({ path: "node_modules/.cache/install-ios.png" });
  });

  test("stays hidden in the installed app", async ({ page }) => {
    await seed(page, { standalone: true });
    await page.goto("/");
    await page.waitForTimeout(500);
    await expect(card(page)).toHaveCount(0);
  });
});

test.describe("in-app browsers", () => {
  test.use({ userAgent: `${devices["iPhone 13"].userAgent} Instagram 350.0.0.0`, hasTouch: true, isMobile: true });

  test("stay hidden, since they cannot install web apps", async ({ page }) => {
    await seed(page);
    await page.goto("/");
    await page.waitForTimeout(500);
    await expect(card(page)).toHaveCount(0);
  });
});
