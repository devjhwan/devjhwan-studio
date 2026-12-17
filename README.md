# devjhwan-studio

devjhwan's personal portfolio site: profile, projects, blog and a work screen.

Built with [Astro](https://astro.build), React and TypeScript. Pages are
prerendered to static HTML by default. The Cloudflare adapter
(`@astrojs/cloudflare`) is configured so pages can later be rendered on a
Cloudflare Worker; nothing is deployed from this repository yet.

| Route       | Page                     |
| ----------- | ------------------------ |
| `/`         | Profile                  |
| `/projects` | Project list             |
| `/blog`     | Blog list                |
| `/work`     | Work screen (placeholder) |

The route list lives in `src/routes.ts`; every page uses the shared layout in
`src/layouts/Layout.astro`, whose header links to all routes.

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
version if needed, then `npm ci`, `astro check`, Vitest and `astro build`.

## Build

```sh
npm run build
```

The output is written to `.cloudflare/output/` (static pages under
`workers/default/assets/`). `npm run preview` serves the build locally.
