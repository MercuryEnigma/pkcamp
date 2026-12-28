# Arcade runtime evidence

Candidate: `@thenick775/mgba-wasm@2.5.1`, source revision
`e974b288bd7e5cfc7c7b96f8b4d32b673ddfb68c`. This is prototype evidence,
not final browser support. Private ROMs and saves are not fixtures.

## Running the browser checks

Run `npm run test:browser` to build the site and run all browser tests.
To run only [Arcade](../tests/browser/arcade.test.mjs) after a build, use
`node --test tests/browser/arcade.test.mjs`. The suite starts its own Vite
preview server. It covers first-visit isolation, returning to the main app,
cartridge selection, booting mGBA with a generated test ROM, responsive
layout and fullscreen. A simulated core and controller make pause, save,
remapping and disconnect checks repeatable.

Optional environment variables

- `ARCADE_ROM` and `ARCADE_SAVE` point to your own local `.gba` and `.sav`.
  Setting `ARCADE_ROM` adds a boot and pause test. The save is optional.
- `ARCADE_GAME` selects the player game (default `ruby`).
- `ARCADE_HACK_ROM` selects a local patched `.gba` for upload and replay
  in place of the small generated ROM.
- `ARCADE_BROWSER_CHANNEL` selects the Playwright browser channel for all
  suites (default `chrome`).

## Current runtime

The [site bootstrap](../src/services/emulator/enableIsolation.ts) installs the
worker at the site base. It covers the application and `mgba/` workers.
The Hub → Play → Trade → Adventure → Play → Hub test checks that the
document and canvas survive these transitions. The dated notes below
describe the earlier Arcade-only prototype.

## 2026-10-17 local production build

`npm run build` produced `dist/arcade/index.html`, the scoped isolation worker,
and unchanged mGBA JS/WASM assets under `dist/arcade/mgba/`. Keeping mGBA there
is required: its pthread worker URL must be within the `/pkcamp/arcade/` service
worker scope. Serving it from `/pkcamp/mgba/` isolated the document but left
the workers uncontrolled and initialization stalled.

A headless Chromium check against `vite preview`, which supplies no isolation
headers, verified:

- first-visit worker registration/reload reached `crossOriginIsolated=true`;
- the service worker controlled Arcade, and five pthread workers loaded;
- `mgba.js` and `mgba.wasm` returned 200 with correct MIME types;
- the real core loaded and ran the repository's unmodified Poké Transporter GB
  utility ROM, then `quitGame()` returned;
- returning to `/pkcamp/` showed the main app with no service-worker controller
  and `crossOriginIsolated=false`;
- the browser reported no page or console errors. WebGL driver-performance and
  deprecated `ScriptProcessorNode` warnings remain upstream behavior.

The same core also booted behind real COOP/COEP response headers. This separated
the initial scoped-worker bug from the package itself.

## 2026-10-17 retail ROM/save round trip (Pokémon Ruby)

This run predates automatic save sync. "Save to Cabin" below is the manual
commit button it replaced; the same complete-snapshot check now gates sync.

All runs used `npm run build` + `vite preview` and headless Chrome, with the
player-owned `Pokemon Ruby.gba` (AXVE, 16 MiB) and a 131,072-byte save from
the gitignored `src/assets/saves/`. Neither is committed. The scripts used
then lived outside the repository. Current tests cover the flows described above.

- **Save callback.** mGBA ignores `addCoreCallbacks` until a core exists, and
  every `loadGame` creates a new core. The adapter now registers after each
  load; before that fix the callback never fired. In-game Start → SAVE → Yes →
  overwrite produced **one** `saveDataUpdatedCallback`. After the 750 ms
  settle, `checkGen3Save` reported a complete newest slot at index **596**
  (the import was 595). Save to Cabin is enabled only for such snapshots.
- **RTC footer.** The committed, downloaded, and reloaded Ruby save is
  **131,088 bytes**: 128 KiB plus mGBA's 16-byte RTC footer.
- **PKHeX.** pkCamp's own `pkhex-wasm` backend (Node) loaded that real save as
  `RubySapphire`, and it passed `assertSaveMatchesCabin('ruby', …)`. It
  re-exported 131,088 bytes with the footer byte-identical and a complete slot
  at index 596.
- **Restart.** Save to Cabin → Reset → Stop → Reload Cabin save read the
  131,088-byte save as bootable, and Play booted it again.
- **Documents.** The player stored the ROM. Back returned to `?zone=arcade`,
  whose chooser then showed Ruby "Game ROM ready" from the same local storage. The
  main app had no service-worker controller and `crossOriginIsolated=false`.
  Direct entry with no or an unknown `?game=` shows "No game chosen" and a
  link to the chooser.
- **Guards.** Back with an uncommitted save prompted and stayed when
  dismissed. After Save to Cabin it left without a prompt, and with no game
  running it never prompted. Reset asks every time.
- **Layout.** At 320×568, 390×844, 768×1024, 1440×900, 844×390, and 667×375
  (touch, no-hover contexts for phones) there was no page overflow. Every
  control was on-screen and at least 44×44, and the screen was exactly 3:2
  and clear of controls. ArrowLeft on the focused volume slider moved the
  slider rather than the game. A pointer in the D-pad's upper-right held
  up + right, rolled to down, and released cleanly.
- **Checks.** `npm test` passes 48 files / 444 tests.
  `npx oxlint --deny-warnings`, `npx tsc -b`, `npm run build`, and
  `git diff --check` all pass.

### 2026-10-18 first-visit isolation fix

The initial bootstrap returned early when `clients.claim()` supplied a service
worker controller, even though the current document had not been fetched with
COOP/COEP. That produced an unisolated player in 13 of 20 fresh contexts. The
bootstrap now reloads every non-isolated player document exactly once after the
worker is ready, using a session flag to prevent loops and clearing it after
isolation succeeds. Against `vite preview`, **20 of 20 fresh headless-Chrome
contexts** reached `crossOriginIsolated=true` and a controlled document through
the page's automatic flow; none retained the reload flag.

## 2026-10-25 owner verification

The project owner verified every current Arcade feature, including the Guide,
on desktop and mobile. This covers the items previously listed as implemented
but unverified: failed-write Retry, the conflict path, pausing on a provider
switch or hidden tab, `beforeunload` on browser close/back, the new-game first
save, audio, multitouch, and rotation.

An uploaded SAV deliberately loads into the session only: the player cannot game-match a save without PKHeX, so a file reaches the
Cabin only after the game writes a new, complete save and automatic sync
stores it.

## Still required before adoption

- GitHub Pages deployment plus repeat, hard-refresh, and direct-entry checks.
- A published supported-browser matrix.
