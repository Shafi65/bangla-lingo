// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { INSTALL_EARLY_SCRIPT } from "@/lib/install-early";
import { promptInstall, startInstallListener } from "@/lib/install";

describe("install event caught before the app hydrates", () => {
  it("is held by the head script and handed to the app", async () => {
    new Function(INSTALL_EARLY_SCRIPT)(); // what the inline <head> script does
    const prompt = vi.fn(async () => {});
    const e = Object.assign(new Event("beforeinstallprompt", { cancelable: true }), {
      prompt,
      userChoice: Promise.resolve({ outcome: "dismissed" as const }),
    });
    window.dispatchEvent(e); // fires before React has mounted anything
    expect(e.defaultPrevented).toBe(true);
    startInstallListener(); // later, from the root layout's effect
    await expect(promptInstall()).resolves.toBe(false); // learner dismissed it
    expect(prompt).toHaveBeenCalledTimes(1);
  });
});
