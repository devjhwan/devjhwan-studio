# devjhwan-studio

devjhwan's personal portfolio site: profile, projects, blog, a work screen and a demo of it.

Built with [Astro](https://astro.build), React and TypeScript. Pages are
prerendered to static HTML; only `/api/work` and the `/work` detail pages run on the Worker. The Cloudflare adapter
(`@astrojs/cloudflare`) is configured so pages can later be rendered on a
Cloudflare Worker. The site is deployed to the `devjhwan-studio` Worker on
Cloudflare's free workers.dev address (see [Deploy](#deploy)).

| Route       | Page                     |
| ----------- | ------------------------ |
| `/`         | Profile                  |
| `/projects` | Project list             |
| `/blog`     | Blog list                |
| `/work`     | Work screen              |
| `/work/jobs`, `/work/issues` | All jobs, all issues |
| `/work/stats` | Jobs, cost and time charts |
| `/work/jobs/{id}`, `/work/issues/{id}`, `/work/projects/{id}` | Job, issue and project details (Worker) |
| `/work/issues/{id}/revisions/{rev}` | One version of an issue's title and body (Worker) |
| `/api/work/*` | Read-only relay to MAO (Worker) |
| `/demo` and the same sub-pages as `/work` | The work screens on a MAO simulated in the browser (detail pages on the Worker) |

## Work screen

`/work` follows the MAO server (https://mao-server.onrender.com) in three
columns: Release PRs (projects with staged jobs and their staging → main pull
request), Open issues, and Active jobs (every In progress, Queued or Blocked
job; a linked one shows its issue). Active jobs lists Blocked, then In progress,
each by job id, then Queued in the order MAO starts them: jobs whose `depends`
are all staged or released first, then those still waiting for one, each by
id. Jobs and issues are always written
"job #n" and "issue #n", never a bare "#n".

Every `/work` page has a two-row menu: the site menu made compact, then "Work"
with the tabs Overview (`/work`), Jobs, Issues, Projects and Stats (job, issue
and project pages mark their kind's tab). The first screen's summary tiles share
the rows of one grid (CSS subgrid), so label, number and note line up.

A card list on the Overview or a project page taller than 1.25 × 420px
(`--height-card-fold`) is cut at 420px with a fade into the card and a
"Show more" / "Show less" button; keyboard focus on a row below the cut opens
it. Open cards stay open through the minute refresh until the page reloads.

Below 768px, Active jobs on the Overview and a project page are cards in a
row that scrolls sideways and snaps to each card, the next one peeking in, all
as tall as the tallest; that card is never folded. Each card shows its pill and
updated time, the title, "job #n · project · issue #n", the first line of the
job's detail (red when Blocked) and, at the bottom, its steps in equal columns
of 22px marks with their names. Previous and Next beside the heading, and the
left and right arrow keys on the focused row, move one card (without smooth
scrolling under a reduced-motion preference). Until the reader scrolls the
cards, refreshes keep the first card in view; after that they keep the same
job's card in view (or the card at its place once that job is gone), jumping
there without animation.

`/work/jobs/{id}`, `/work/issues/{id}` and `/work/projects/{id}` show one job
(title and state, a progress card with the pipeline and a status box,
properties, criteria, the request as Markdown (collapsed), runs as cards with their total cost and an
activity timeline), issue (title and state, a progress card with a bar of its
linked jobs by state, properties, the body as Markdown folded past 180px,
child issues, linked jobs with their pipelines and an activity timeline) or project (summary, release
waiting, active jobs, open issues, the latest released or cancelled jobs and a
Jobs chart of its last 12 weeks).
They are rendered on request as a shell only; React loads the data.

Both activity timelines show the newest 10 events first, then "Show all"; each
line has its time, its action, who made it (`system` for MAO's own changes) and
its detail. An issue's timeline holds its own events and its jobs' milestones,
written "job #57 staged" and linked to the job; an "edited" line links to
`/work/issues/{id}/revisions/{rev}` and shows "버전 k", its place in the
issue's revision list (the detail as MAO sends it when that list can't be read). That page shows one version of the issue's
title and body ("버전 k / total") with two tabs: 변경 사항, a line diff
against the version before it (title first, unchanged runs folded beyond 2
lines of context, changed words marked), and 본문, the version as Markdown.
The first version shows only 본문. Clicking a
job or issue row on any `/work` screen opens the same content in a panel: from
the right with a ">" button at 768px and wider, as a popup with an X below. Its
path ("issue #15 > job #35", "issue #12 > issue #15") and every link in it go
to the detail pages; panels never stack. The job or issue number shows in the
page heading or the panel path, not again under the title.

`/work/jobs` lists every job and `/work/issues` every issue, 20 a page in
MAO's order, with Previous and Next and the position ("3 / 12"). Jobs can be
filtered by project and MAO state (`queued` … `cancelled`) and show their label
(In progress, Queued, Blocked, Staged, Released or Cancelled); issues by state
(Open at first, Closed or all), project and top-level only, and show Open or
Closed and "↳ issue #n" for a parent. Both have a search (MAO `q`, at most 200
characters). The filters, search and page are kept only on the page: never in
the address or in storage. Rows open the panel; closing it leaves the list as it
was.

`/work/stats` charts MAO's `GET /stats`: a Day / Week / Month switch (Week at
first) and a project select, kept only on the page. Three tiles show the
implement + QA cost and the jobs released in the current day, week or month,
with how many were registered, and the average minutes per registered job. Three
cards chart the last 30 days, 12 weeks or 12 months in Madrid time: Jobs
(registered and released, side by side), Cost (implement and QA, stacked) and
Time (waiting, working and QA, stacked, in minutes or hours). Jobs and Cost sit
side by side from 768px, Time below them. The charts are SVG drawn by React at
the card's real width (`src/components/StatsChart.tsx`), filled with
`--color-series-1` to `-3`; each has a legend, a tooltip per column on hover or
tap, and a Table button that shows the same numbers, newest first.

Every view loads in the browser from `/api/work`, then again every minute with
`If-None-Match` while the tab is visible. A failed refresh keeps what is shown
and shows "Couldn't refresh" with the time of the last success. An unknown id
shows "job #n not found" (likewise for issues and projects).

The relay is `src/pages/api/work/[...path].ts` (logic in
`src/lib/work/relay.ts`). It relays `GET /api/work/jobs`, `/issues`,
`/projects`, `/stats`, `/jobs/{id}`, `/issues/{id}`, `/issues/{id}/revisions` and
`/issues/{id}/revisions/{rev}` (digits-only ids) to the same MAO
paths, passing on only `If-None-Match` and the query parameters `state`,
`page`, `size`, `project_id`, `q` (at most 200 characters), `parent_id` and
`issue_id` (digits) and `top_level` (`true` or `false`), and to `/stats` only
`unit` (`day`, `week` or `month`) and `project_id`; a value not in that
form is dropped. A MAO 404 is passed back as 404. It drops the visitor's
headers and adds `Authorization: Bearer <MAO_READ_TOKEN>`, a read-scope MAO
token kept as a Worker secret. Other paths answer 404 and other methods 405.
Any other MAO failure answers the same 502; the cause goes only to the Worker log.
`/api/work` relies on Cloudflare Access; it does not verify the Access JWT.

Every page uses the shared layout in `src/layouts/Layout.astro`. Its header
links to Profile, Projects, Blog and Demo (the menu is in `src/routes.ts`); `/work` is
not in the menu and is reached by its address. A page passes `width="wide"` to
the layout for the 1200px column instead of the 720px text column.

## Demo

`/demo` shows MAO working without MAO: the same screens as `/work` (Overview,
Jobs, Issues, Projects, Stats, the panel and the job, issue, project and
revision pages), with the work header's tabs going to `/demo` pages. The views
get their data source from `SourceContext` (`src/components/WorkParts.tsx`):
`/work` uses the real `fetch` to `/api/work`, `/work` links and the minute
refresh; `/demo` (`src/components/Demo.tsx`) passes a fetch that answers the
same `/api/work/...` requests in the browser, `/demo` links and a refresh every
second. `/demo` never makes a network request for data and needs no Access
session; its data is sample data only.

The simulation is `src/lib/demo`: `sim.ts` holds the sample projects
(`shop-api`, `notes-web`, `auth-service`), issues and jobs and replays the world
from a start time, a seed and the visitor's actions; `api.ts` answers the API
requests in MAO's shapes with ETags and 304s, and builds `/stats` from made-up
history before the start plus the simulated jobs; `demo.ts` keeps the state in
the tab's `sessionStorage` (key `mao-demo`), so the demo goes on across `/demo`
pages and reloads and starts fresh in a new tab or with Reset.

A job goes queued → implement → CI → QA → staged → released in about a minute
at 1x; a CI failure (gitleaks finds a test key) or a QA failure is followed by a
fix session, CI and QA again. Autopilot, on at first, opens an issue and a job
3 seconds after fewer than 2 jobs are in progress or queued (QA fails in about
30% of them, CI in about 10%). The banner on every `/demo` page has Autopilot,
1x / 4x and Reset; the Overview also has a "Start a scenario" row: Bug fix
(clean), New feature (QA fails once), Security patch (CI fails) and Fail then
retry (QA fails twice), each opening an issue and a job that follows it.

## Design rules

All styles live in `src/styles/global.css` and use only the CSS custom
properties defined at its top: colours (light values, with dark values that
follow the device's `prefers-color-scheme`), the eight spacing steps (4–64px),
the two content widths, the system font stacks and the heading sizes. The one
breakpoint is 768px. Every text colour has at least 4.5:1 contrast against the
background in both light and dark. No font files, font service or CSS framework
is used.

## Requirements

Node 22 (the exact version is in `.nvmrc`; run `nvm use` if you use nvm) and npm.

## Install

```sh
npm ci
```

## Run locally

```sh
npm run dev
```

Then open http://localhost:4321.

## Test

```sh
npm run check   # astro check: type-checks .astro and TypeScript files
npm test        # Vitest unit tests (src/**/*.test.ts[x])
```

`bash test.sh` runs the full check that CI runs: it installs the pinned Node
version if needed, then `npm ci`, `astro check`, Vitest and `astro build`, and
finally `cf deploy --prebuilt --dry-run`, which checks that the build output is
deployable without uploading anything and without Cloudflare credentials.

## Build

```sh
npm run build
```

The output is written to `.cloudflare/output/` (static pages under
`workers/default/assets/`). `npm run preview` serves the build locally.

## Deploy

Every push to `main` (that is, every merged release PR) deploys the site with
`.github/workflows/deploy.yml`. Pull requests and other branches never deploy,
and there is no staging or preview deployment.

The workflow runs in the GitHub environment `production`: it runs `npm ci`,
`npm run build`, then `npx cf deploy --prebuilt --secrets-file <file>`, which
uploads the build in `.cloudflare/output/` with the Cloudflare CLI (`cf`). The
credentials come from the environment secrets `CLOUDFLARE_API_TOKEN` and
`CLOUDFLARE_ACCOUNT_ID`. The environment secret `MAO_READ_TOKEN` is written to a
JSON file in the runner's temp directory and uploaded as the Worker secret of
the same name; the file is never committed or printed and is deleted after the
step.

The Worker is configured in `cloudflare.config.ts`: its name
(`devjhwan-studio`) and compatibility date. The Astro adapter adds the entry
point and static assets. No account id, token or other account setting is kept
in the repository. The site is served at
`https://devjhwan-studio.<account subdomain>.workers.dev`.

`cf` replaces Wrangler for this project: `@astrojs/cloudflare` 15 builds to the
Cloudflare Build Output format in `.cloudflare/output/`, which `wrangler deploy`
refuses, and the adapter fails the build if a `wrangler.json(c)` exists.

### One-time setup

1. **Cloudflare API token.** In the Cloudflare dashboard, go to *My Profile →
   API Tokens → Create Token* and use the **Edit Cloudflare Workers** template.
   Limit it to your account. Copy the token; it is shown only once.
2. **Account id.** In the dashboard, open *Workers & Pages*; the account id is
   shown in the sidebar (also in the URL after `dash.cloudflare.com/`).
3. **GitHub environment.** In the repository, go to *Settings → Environments →
   New environment*, name it `production`. Under *Deployment branches and
   tags*, choose *Selected branches and tags* and add only `main`. Add three
   environment secrets: `CLOUDFLARE_API_TOKEN` (the token),
   `CLOUDFLARE_ACCOUNT_ID` (the account id) and `MAO_READ_TOKEN` (a read-scope
   MAO token, for `/work`). Because the secrets belong to an
   environment limited to `main`, workflows running on pull request branches
   cannot read them.
4. **Cloudflare Access (after the first deployment).** Until a domain is
   bought, the whole site stays private. In the dashboard, open *Workers &
   Pages → devjhwan-studio → Settings → Domains & Routes*, and on the
   `workers.dev` row turn on **Cloudflare Access**. Then edit the Access
   application it creates so its policy allows only your own email address.
   Later, with a custom domain, only `/work` and `/api/work/*` will be
   protected.
