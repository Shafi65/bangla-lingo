import { expect, test, type Page } from "@playwright/test";

// Settings → Voice, and the "device voice" hint next to a play button (production build).
const ONBOARDING_KEY = "banglalingo.onboarding.v1";
const PROGRESS_KEY = "banglalingo.progress.v1";

test.beforeEach(async ({ page }) => {
  await page.addInitScript((k) => {
    if (!localStorage.getItem(k)) localStorage.setItem(k, JSON.stringify({ version: 1, completed: true, skipped: true }));
  }, ONBOARDING_KEY);
});

const savedVoice = (page: Page) =>
  page.evaluate((k) => JSON.parse(localStorage.getItem(k) || "{}").settings?.voice, PROGRESS_KEY);

test("Settings → Voice offers female, male and mix, defaults to female and is remembered", async ({ page }) => {
  await page.goto("/settings");
  const group = page.getByRole("group", { name: "Voice", exact: true });
  await expect(group.getByRole("radio")).toHaveCount(3);
  await expect(group.getByRole("radio", { name: /Female.*Nabanita/ })).toBeChecked();
  await expect(group.getByRole("radio", { name: /Male.*Pradeep/ })).not.toBeChecked();

  await group.getByText("Male", { exact: true }).click();
  await expect(group.getByRole("radio", { name: /Male.*Pradeep/ })).toBeChecked();
  expect(await savedVoice(page)).toBe("male");

  await page.getByRole("group", { name: "Voice", exact: true }).getByText("Mix").click();
  expect(await savedVoice(page)).toBe("mix");
  await page.reload();
  await expect(page.getByRole("group", { name: "Voice", exact: true }).getByRole("radio", { name: /Mix/ })).toBeChecked();
});

test("the privacy page names both computer-generated voices", async ({ page }) => {
  await page.goto("/privacy");
  await expect(page.getByText(/Nabanita \(female\)/)).toBeVisible();
  await expect(page.getByText(/Pradeep \(male\)/)).toBeVisible();
});

test("a play button says 'Device voice' for a few seconds when it falls back to the device, not otherwise", async ({ page }) => {
  // A device with a Bengali voice, and recorded clips that cannot be loaded: playback falls back to the device.
  await page.addInitScript(() => {
    const stub = {
      speaking: false, pending: false, paused: false, cancel() {}, resume() {}, speak() {},
      getVoices: () => [{ lang: "bn-BD", name: "Stub Bengali", default: true, localService: true, voiceURI: "stub" }],
      addEventListener() {}, removeEventListener() {},
    };
    Object.defineProperty(window, "speechSynthesis", { value: stub, configurable: true });
    // The stub's voice is a plain object, which the real utterance would refuse as `voice`.
    Object.defineProperty(window, "SpeechSynthesisUtterance", {
      value: class { text: string; constructor(t: string) { this.text = t; } },
      configurable: true,
    });
  });
  await page.route("**/audio/*.mp3", (r) => r.abort());
  await page.goto("/guide/u01-basics");
  const play = page.getByRole("button", { name: /^Play audio/ }).first();
  const hint = play.locator("xpath=..").getByTestId("device-voice-hint"); // the hint beside this button
  await expect(hint).toHaveText("");
  await play.click();
  await expect(hint).toHaveText("Device voice");
  await expect(hint).toHaveAttribute("aria-live", "polite");
  await expect(hint).toHaveText("", { timeout: 8_000 }); // not naggy: it goes away by itself
});

test("no hint when a recorded clip plays", async ({ page }) => {
  await page.addInitScript(() => {
    HTMLMediaElement.prototype.play = function () {
      return Promise.resolve();
    };
  });
  await page.goto("/guide/u01-basics");
  const first = page.getByRole("button", { name: /^Play audio/ }).first();
  await first.click();
  await expect(first.locator("xpath=..").getByTestId("device-voice-hint")).toHaveText("");
});

test("the male voice's index is fetched only when Male or Mix is chosen, and only once", async ({ page }) => {
  const hits: string[] = [];
  page.on("request", (r) => {
    if (r.url().includes("/audio-index/")) hits.push(r.url());
  });
  await page.goto("/settings");
  await expect(page.getByRole("group", { name: "Voice", exact: true })).toBeVisible();
  await page.waitForTimeout(500);
  expect(hits).toHaveLength(0);
  const group = page.getByRole("group", { name: "Voice", exact: true });
  await group.getByText("Male", { exact: true }).click();
  await expect.poll(() => hits.length).toBe(1);
  expect(hits[0]).toMatch(/\/audio-index\/pradeep\.[0-9a-f]+\.json$/);
  await group.getByText("Mix").click();
  await group.getByText("Male", { exact: true }).click();
  await page.waitForTimeout(500);
  expect(hits).toHaveLength(1);
});
