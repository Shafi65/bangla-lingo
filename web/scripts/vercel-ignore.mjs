#!/usr/bin/env node
// Vercel "Ignored Build Step" (wired up in vercel.json as ignoreCommand; runs in the Root Directory, web/).
//
// Vercel's contract: exit 1 = go ahead and build, exit 0 = skip the build (the deployment is Canceled).
// Rules, first match wins:
//   1. Production (VERCEL_ENV=production) or the branch "main": always build. Never skipped.
//   2. A branch starting with "wip/": skip (an explicit opt-out for scratch work).
//   3. A branch with an open pull request (VERCEL_GIT_PULL_REQUEST_ID is set): build a preview.
//   4. Any other branch: skip.
// Anything unexpected (no branch name, not running on Vercel) builds, so the check can only ever save a
// build, never lose one. Docs: https://vercel.com/docs/environment-variables/system-environment-variables
import { pathToFileURL } from "node:url";

export const MAIN_BRANCH = "main";
export const SKIP_PREFIX = "wip/";

/** @param {Record<string, string | undefined>} env @returns {{ build: boolean, reason: string }} */
export function decide(env) {
  const branch = (env.VERCEL_GIT_COMMIT_REF ?? "").trim();
  const pr = (env.VERCEL_GIT_PULL_REQUEST_ID ?? "").trim();
  if (env.VERCEL_ENV === "production") return { build: true, reason: "production deployment" };
  if (branch === MAIN_BRANCH) return { build: true, reason: `branch ${MAIN_BRANCH}` };
  if (!branch) return { build: true, reason: "no branch name available" };
  if (branch.startsWith(SKIP_PREFIX)) return { build: false, reason: `branch ${branch} starts with ${SKIP_PREFIX}` };
  if (pr) return { build: true, reason: `branch ${branch} has pull request #${pr}` };
  return { build: false, reason: `branch ${branch} has no open pull request` };
}

/** Exit code for Vercel: 1 builds, 0 skips. */
export const exitCodeFor = (env) => (decide(env).build ? 1 : 0);

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const d = decide(process.env);
  console.log(`${d.build ? "Building" : "Skipping build"}: ${d.reason}`);
  process.exit(d.build ? 1 : 0);
}
