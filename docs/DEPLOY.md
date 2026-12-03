# Deploying to Vercel

The web app lives in `web/` and reads the course data in `content/` (outside the app folder), so a few
settings matter.

## Vercel project settings

| Setting | Value |
|---|---|
| Framework preset | Next.js (default) |
| Root Directory | `web` |
| Include files outside the root directory in the Build Step | **Enabled** (needed so `../content` is available) |
| Package manager | npm (default, uses `web/package-lock.json`) |
| Build / install commands | defaults |

`web/next.config.ts` sets `outputFileTracingRoot` and `turbopack.root` to the repo root and lists the
`content/` JSON in `outputFileTracingIncludes`, so the files the server reads at request time
(for example `/offline/precache.json`) are packed into the serverless output.

## Environment variables (all optional)

| Name | Effect |
|---|---|
| `AZURE_TRANSLATOR_KEY` | Turns on machine translation on the Translate page. Server-only. Without it the page says machine translation isn't set up and the course dictionary still works. |
| `AZURE_TRANSLATOR_REGION` | Region of the Azure Translator resource, e.g. `southeastasia`. Server-only. |
| `NEXT_PUBLIC_ALLOW_INDEXING` | Set to `1` to let search engines index the site. Default: blocked (robots.txt disallows everything and pages are `noindex`). Read at build time: redeploy after changing it. |
| `NEXT_PUBLIC_INDEX_WORD_PAGES` | Set to `1` to let search engines index only the public word pages (`/bengali` and `/bengali/<word>`, with a sitemap) while the rest of the site stays blocked. Implied by `NEXT_PUBLIC_ALLOW_INDEXING=1`. Read at build time. |
| `NEXT_PUBLIC_SITE_URL` | Public origin for canonical links, the sitemap and share cards, e.g. `https://example.org`. Default: Vercel's production domain, else `https://bangla-lingo.vercel.app`. Read at build time. |
| `NEXT_PUBLIC_AUDIO_BASE` | Where recorded clips are served from. Default `/audio` (same site). Set to another host or path, e.g. `https://audio.example.org`, to keep clips out of each deployment. Read at build time. Before using another origin, the offline service worker must be taught about it (see `docs/AUDIO.md`). |
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase project URL. With the next one, turns on optional accounts and cross-device sync. Public. Read at build time. See `docs/ACCOUNTS.md`. |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | The Supabase anon / publishable key (never the service-role key). Public by design: Row Level Security limits it to each user's own rows. Read at build time. |
| `NEXT_PUBLIC_AUTH_PROVIDERS` | Extra sign-in buttons, comma-separated; `google` is supported once enabled in Supabase. Read at build time. |

`web/.env.example` lists the names with no values. No secrets are committed; set real values only in
Vercel (or a git-ignored `web/.env.local`). See `docs/TRANSLATE.md` for the translator setup.

## Previews

Every push to a branch and every pull request gets its own preview URL. Previews use the same settings
and are also blocked from search engines unless `NEXT_PUBLIC_ALLOW_INDEXING=1` is set for the Preview
environment. Environment variables can be scoped per environment (Production, Preview, Development), so
the translator key can be left out of previews.

## Notes

- Progress is stored in each visitor's browser. Without the Supabase variables the server keeps no user
  data. With them, learners who choose to sign in also get a synced copy in Supabase (see
  `docs/ACCOUNTS.md` for the setup, and `/privacy` in the app).
- Set the Supabase variables for **Production** and **Preview** and redeploy. Previews need the preview
  wildcard in Supabase's redirect URLs (`docs/ACCOUNTS.md`, "Auth settings"); without it, sign-in links
  from a preview land on the production site.
- The database schema lives in `supabase/migrations/`; Vercel doesn't run it. Apply new migrations in the
  Supabase SQL editor or with `npx supabase db push` before deploying code that needs them.
- Responses carry basic security headers (no sniffing, strict referrer policy, microphone allowed for
  this site only, no framing). There is no script CSP.
- The offline service worker names its cache after the deployment id, so each deploy refreshes it.

## Keeping deployment storage low

Every deployment stores its full output (static files such as `public/`, the prerendered pages, and the
function bundles) until its retention period ends, and it all counts towards Deployment Storage.

**Retention policy.** In the project: Settings -> Build and Deployment -> Deployment Retention Policy. A
good setting for this project:

| Deployment state | Keep for |
|---|---|
| Production | 7 days |
| Pre-Production (previews) | 7 days |
| Canceled | 1 day |
| Errored | 1 day |

Vercel always keeps some deployments regardless of age (on Hobby: the last 3 deployments, the last 3 ready
production deployments, and anything with a production alias), so rollback to the current release is not
affected. Deleted deployments can be restored for a short recovery period.

**Ignored Build Step.** `web/vercel.json` sets `ignoreCommand` to `node scripts/vercel-ignore.mjs`. Vercel
skips the build when the script exits 0 (the deployment shows as Canceled and stores nothing) and builds when
it exits 1:

- Production builds and the `main` branch are never skipped.
- Other branches build only when they have an open pull request (Vercel sets `VERCEL_GIT_PULL_REQUEST_ID`;
  it is empty if the branch was pushed before the pull request existed, so push once more after opening it).
- Branches whose names start with `wip/` are never built, even with a pull request.
- If the branch name is unknown, it builds.

The rules and tests are in `web/scripts/vercel-ignore.mjs` and `web/tests/vercel-ignore.test.ts`. To use the
dashboard instead, set Settings -> Build and Deployment -> Ignored Build Step to a custom command; a command
in `vercel.json` overrides the dashboard value.

**Function bundles.** `web/next.config.ts` lists `outputFileTracingExcludes` so the image library (`sharp`,
unused: the app does not use `next/image`) and the audio folders are never traced into functions. Content
JSON that routes read at run time stays included through `outputFileTracingIncludes`. After changing either
list, run `npm run build` and check that the pages still render.

**Pages that render on demand.** A full prerender was ~308 MB per deployment (about 196 MB for the ~970 word pages and
their share cards, 55 MB for the reviewer). Now only the first 50 taught words (`PRERENDER_WORD_COUNT` in
`src/lib/wordpages/data.ts`) and their share cards are prerendered, plus the reviewer index and the first reviewer
lesson (~68 MB in total). Every other `/bengali/<word>`, its `opengraph-image` and `/reviewer/<lesson>` render on the
first request (the first visit streams from the shell) and are then served from Next's ISR cache. The sitemap still
lists every word. `/lesson` and `/guide` stay prerendered because the offline precache needs them (`/bengali` stays out
of it).

**Check usage.** Vercel dashboard -> Usage -> Deployment Storage (and Functions Storage), grouped by project.
To see what one deployment holds, open it and use Resources (static files and each function's size).
