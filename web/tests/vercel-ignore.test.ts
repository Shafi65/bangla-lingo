import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { decide, exitCodeFor } from "../scripts/vercel-ignore.mjs";

const SCRIPT = path.resolve(import.meta.dirname, "..", "scripts", "vercel-ignore.mjs");

describe("vercel ignore step", () => {
  it("never skips production or main", () => {
    expect(decide({ VERCEL_ENV: "production", VERCEL_GIT_COMMIT_REF: "wip/x" }).build).toBe(true);
    expect(decide({ VERCEL_ENV: "preview", VERCEL_GIT_COMMIT_REF: "main" }).build).toBe(true);
    expect(decide({ VERCEL_ENV: "production" }).build).toBe(true);
  });

  it("skips wip/ branches, even with a pull request", () => {
    expect(decide({ VERCEL_ENV: "preview", VERCEL_GIT_COMMIT_REF: "wip/audio" }).build).toBe(false);
    expect(decide({ VERCEL_ENV: "preview", VERCEL_GIT_COMMIT_REF: "wip/audio", VERCEL_GIT_PULL_REQUEST_ID: "7" }).build).toBe(false);
  });

  it("builds a branch only when it has a pull request", () => {
    expect(decide({ VERCEL_ENV: "preview", VERCEL_GIT_COMMIT_REF: "feature/x", VERCEL_GIT_PULL_REQUEST_ID: "12" }).build).toBe(true);
    expect(decide({ VERCEL_ENV: "preview", VERCEL_GIT_COMMIT_REF: "feature/x", VERCEL_GIT_PULL_REQUEST_ID: "" }).build).toBe(false);
    expect(decide({ VERCEL_ENV: "preview", VERCEL_GIT_COMMIT_REF: "feature/x" }).build).toBe(false);
  });

  it("builds when it cannot tell (fails open)", () => {
    expect(decide({}).build).toBe(true);
    expect(decide({ VERCEL_ENV: "preview", VERCEL_GIT_COMMIT_REF: "  " }).build).toBe(true);
  });

  it("uses Vercel's exit codes: 1 builds, 0 skips", () => {
    expect(exitCodeFor({ VERCEL_ENV: "production" })).toBe(1);
    expect(exitCodeFor({ VERCEL_ENV: "preview", VERCEL_GIT_COMMIT_REF: "topic" })).toBe(0);
  });

  it("the CLI exits with those codes", () => {
    const run = (env: Record<string, string>) =>
      spawnSync(process.execPath, [SCRIPT], { env: { PATH: process.env.PATH ?? "", ...env } as unknown as NodeJS.ProcessEnv, encoding: "utf8" });
    const skip = run({ VERCEL_ENV: "preview", VERCEL_GIT_COMMIT_REF: "wip/a" });
    expect(skip.status).toBe(0);
    expect(skip.stdout).toMatch(/Skipping build/);
    expect(run({ VERCEL_ENV: "production", VERCEL_GIT_COMMIT_REF: "main" }).status).toBe(1);
  });

  it("vercel.json points ignoreCommand at the script", () => {
    const cfg = JSON.parse(fs.readFileSync(path.resolve(import.meta.dirname, "..", "vercel.json"), "utf8"));
    expect(cfg.ignoreCommand).toBe("node scripts/vercel-ignore.mjs");
    expect(fs.existsSync(SCRIPT)).toBe(true);
  });
});
