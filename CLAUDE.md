# BanglaLingo — contributor rules for Claude

Gamified Bengali course for English speakers. `web/` is the Next.js app; `content/` is course data.

- **Content is data, not code.** Lessons live in `content/` as JSON per `docs/CONTENT_SCHEMA.md`; the app never hard-codes lesson text.
- **Lessons go through the pipeline** in `docs/LESSON_PIPELINE.md`: lexicon → plan → `npm run gen:lesson` → curate. Never use a spelling that isn't in `content/lexicon/`.
- Every Bengali item has `bn`, `tr` (per `content/TRANSLITERATION.md`) and `en`. Variety: Standard Colloquial Bengali, Bangladesh usage; Kolkata variants in `notes`/`kolkata`.
- Before committing: `npm run validate` and `npm --prefix web run build` must pass.
- **Keep the brand original:** never name or imitate another app's brand (names, mascots, signature colours, fonts, sounds, illustrations) in code, UI copy or docs. Mechanics like streaks and XP are fine.
- Planning notes, logs and review notes are kept outside this repo — don't add them here.
- Contributors other than the owner: work on a branch and open a pull request; don't push to main.

## Working alongside other sessions

Several Claude sessions often work on this repo at the same time (e.g. one on game features, one on open-source tools). To keep them from colliding:

1. **Look before you start.** Run `gh api repos/Shafi65/bangla-lingo/pulls --jq '.[] | "#\(.number) \(.head.ref): \(.title)"'` to see open PRs and branches. If the project's `BanglaLingo-claims.md` doc is available to you, read it too. If someone else's open PR already covers your files, tell the owner before you continue.
2. **Every session works on its own branch and in its own clone, even the owner's sessions.** Start from the latest `main` (`git fetch origin main`, then branch from `origin/main`). Never push to `main` while other sessions are running, and never stash, switch branches or reset in a working tree that another session is using.
3. **Claim early.** Open a draft PR as soon as you have a first commit. Name the shared files you expect to touch in the PR description, and add a line to `BanglaLingo-claims.md` if you can reach it. The list of open PRs is the live record of who is doing what.
4. **Stay in your lane.** Keep changes inside your feature's own folders. Touch these shared files only as much as you need to, and say so in the PR:
   - `package.json` and `package-lock.json`
   - `web/next.config.ts`
   - `web/src/components/SettingsPanel.tsx`, `AppShell` and other navigation
   - `content/scripts/validate.mjs` and `lib.mjs`
   - `content/lexicon/`
   - `docs/CONTENT_SCHEMA.md`

   Add new checks as their own module that `validate.mjs` imports, rather than writing them inline.
5. **Small PRs, merged one at a time.** Before a PR merges, update it from the latest `main` by rebasing or merging, then re-run `npm run validate`, `npm --prefix web run build` and the unit tests. After any merge, every other open PR updates from `main` before it merges. Lockfile conflicts: take `main`'s lockfile and re-run `npm install` (`npm --prefix web install` for web dependencies). Never hand-merge a lockfile.
6. **Shared planning docs.** In the claude.ai project, saving a doc replaces the whole file, so two sessions editing the tracker overwrite each other. Write your progress in your own session doc (`claude/sessions/<topic>.md`). If you must edit a shared doc, re-read it immediately before saving and change only your own lines.
