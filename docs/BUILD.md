# Build, deploy, and checks

How the static site is built, deployed to GitHub Pages, and verified. The
[application overview](../ARCHITECTURE.md) covers runtime pages and services.

`npm run setup:pkhex-wasm` (`scripts/setup-pkhex-wasm.mjs`) fetches the pinned
`vendor/pkhex-wasm` source, refuses to reset a mismatched checkout, and packages
the ignored local `pkhex-wasm` dependency before `npm ci`. `npm run build` runs
`tsc -b`, then `vite build` with five HTML entries (Start, `hub/`, `camp/`,
`lab/`, `arcade/`) under the `/pkcamp/` base, then `package-licenses.mjs`, which
checks the .NET runtime notices and publishes license files to `dist/licenses/`.
Vite plugins serve and copy the PKHeX runtime to `pkhex-wasm/wasm/` and
the mGBA loader and WASM to `mgba/`. Vite dev supplies cross-origin isolation
headers. On a static host, [isolation-sw.js](../public/isolation-sw.js)
covers documents and workers under the site base. A fresh browser may reload
once before React mounts. Preview exercises this static hosting path.
The `deploy.yml` workflow (Node
24, .NET 10, `wasm-tools`) runs setup, install, `check:i18n`, lint, tests, and
build, then deploys `dist/` to Pages.

## Running tests

Run these from the repository root after setup.

| Command | Coverage |
| --- | --- |
| `npm test` | Vitest runs the tests next to the code in `src/`. Some checks require private save or ROM fixtures and skip when absent. |
| `npm run test:browser` | Builds the site, then runs all browser journeys using Playwright and an installed Chrome. |
| `npm run lint` and `npm run check:i18n` | Check source code, interface text and translation keys. |

[The browser harness](../tests/browser/browser.mjs) starts and stops its own
Vite servers and gives each test fresh browser storage. [Navigation](../tests/browser/navigation.test.mjs)
and [hardware](../tests/browser/hardware.test.mjs) use the dev server so a test can
substitute a parser or device module. The [component harness](../tests/browser/navigation.tsx)
sets up draft and guard states without a cloud account. [Arcade](../tests/browser/arcade.test.mjs)
uses the production build with Vite preview. See [Arcade runtime evidence](ARCADE_RUNTIME.md)
for browser and ROM options.

To run one suite, use `node --test tests/browser/navigation.test.mjs`.
For Arcade, run `npm run build` first and rebuild after source edits.
The browser suites are local checks. The deployment workflow runs Vitest.

```mermaid
flowchart TB
  Setup["setup:pkhex-wasm<br/>pinned source → vendor package"] --> Install["npm ci"]
  Install --> Checks["check:i18n · lint · vitest"]
  Checks --> Build["tsc -b · vite build (5 entries)<br/>PKHeX WASM · mgba · isolation-sw.js"]
  Build --> Licenses["package-licenses → dist/licenses"]
  Licenses -->|Deploy workflow| Pages["dist/ → GitHub Pages"]
  Browser["npm run test:browser"] --> Build
  Licenses -->|Local browser checks| BrowserTests["Node test runner + Playwright"]
  BrowserTests --> Dev["Vite dev · navigation and hardware"]
  BrowserTests --> Preview["Vite preview · Arcade"]
```
