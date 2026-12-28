# Learn React by rebuilding one trip through pkCamp

Follow **Start → Hub → Camp → Move → Back** first. You can make this trip
without a save, a ROM, a Dropbox account or a device. Complete the
[one-time setup](../README.md#build-and-corresponding-source), run
`npm run dev`, and open the URL Vite prints. Press **Start**, choose **Continue without a game**
and confirm. Keep the address bar visible.

## 1. Start with two components

Read [main.tsx](../src/main.tsx) and [App.tsx](../src/App.tsx) from the
outside in. React mounts one tree in the HTML root. On a fresh visit the
title renders while React loads [Site](../src/Site.tsx). Pressing Start sets
`started` to true. A direct link starts with it already true. Open
[Campsite](../src/pages/Campsite.tsx) and find the hooks above
`if (!started) return null`. Those hooks can do useful work while the
player reads the title. Then find the JSX for `WorldMap`.

Try this smaller version in a scratch component. It has the same division
of responsibility as the Hub. The child renders a button. The parent decides
what pressing it means.

```tsx
import { useState } from 'react'

function MapButton({ onCamp }: { onCamp: () => void }) {
  return <button onClick={onCamp}>Camp</button>
}

export function Trip() {
  const [page, setPage] = useState<'hub' | 'camp'>('hub')
  if (page === 'hub') return <MapButton onCamp={() => setPage('camp')} />
  return <button onClick={() => setPage('hub')}>Back</button>
}
```

Add a Move button. Make Back from Move return to Camp and Back from Camp
return to the Hub. Refresh during Move. The reset shows why the full app
stores the current page and mode in the URL.

## 2. Follow one click through the real app

| Step | Find this code | What to watch |
| --- | --- | --- |
| Press Camp | [WorldMap](../src/pages/hub/WorldMap.tsx) | Both the tile and the keyboard-accessible control use the same `onCamp` callback. |
| Choose the destination | [Campsite](../src/pages/Campsite.tsx) | The callback builds the Camp URL with `mode: 'summary'`. |
| Check for unsaved work | [NavigationProvider](../src/pages/context/NavigationProvider.tsx) | `navigate` returns false if a guard cancels. Otherwise it updates browser history and React state. |
| Render the result | [routing.ts](../src/pages/routing.ts) and [CampPage](../src/pages/pokestorage/camp/CampPage.tsx) | `resolveRoute` validates the new location. Campsite renders CampPage for the selected game. |

Enter Move, press the browser's Back and Forward buttons, then press the
app's Back button. Compare `popState` with `navigate`. Try reloading
`/pkcamp/camp/?mode=move` and then opening `/pkcamp/camp/?mode=unknown`.
Predict each result using the [route tests](../src/pages/routing.test.ts).

## 3. Decide how long state should live

- **One component.** The Hub uses `useState` for the highlighted tile.
  Leaving the Hub discards that selection.
- **One round trip.** In [CollectionView](../src/pages/pokestorage/lab/CollectionView.tsx),
  `open` sends a match to `onOpenInCamp`. Campsite remembers the destination
  after navigation succeeds. It keeps Lab mounted and hidden so Back can
  restore the same entry. Open Map goes to the Hub. Leaving Camp or changing
  games clears the visit. Follow `visitFromLab` in the
  [browser tests](../tests/browser/navigation.test.mjs) to reproduce both exits.
- **Many components.** [PkHexProvider](../src/pages/context/PkHexProvider.tsx)
  uses `useSyncExternalStore` to subscribe to the save parser. Site starts
  the parser in the background. Context lets a screen use its result or
  wait if the player gets there first.
- **Across reloads.** [useAdventureServices](../src/pages/context/useAdventureServices.ts)
  connects the selected game to [activeGame](../src/services/activeGame/index.ts).
  Trace a move from `movePokemon` to the draft, then follow Save to
  [storage](../src/services/storage/ARCHITECTURE.md). A draft can be discarded.
  A committed edit can be read by a new page.

### Watch a slow transition

Start with [usePreload](../src/pages/context/usePreload.ts). Its effect
starts a download and saves the result in state. When Camp is ready,
React can render it on the first click. If the download is still running,
the same click shows the selected bubble until the page can render.
Compare this with [useZoneEntry](../src/pages/context/useZoneEntry.ts),
which checks the data that each page needs.

Find the test named “Start waits for storage” in
[navigation.test.mjs](../tests/browser/navigation.test.mjs). It holds three
promises open and resolves them one at a time. Follow the click from
[StartMenu](../src/pages/hub/StartMenu.tsx) to
[useZoneEntry](../src/pages/context/useZoneEntry.ts). Predict which screen
will be visible after each promise resolves. Then check the assertions.
Compare this with “An idle title prepares all five cartridges”. The same
[cartridge hook](../src/pages/hub/useCartridges.ts) finishes before Start in
that test. The menu appears immediately without another round of checks.

[BubbleTransition](../src/pages/hub/BubbleTransition.tsx) keeps a temporary,
inert copy of the previous screen. In [loading.css](../src/pages/hub/loading.css),
find `[data-turning]::before`. Only the reflections rotate, so the text stays
upright. With reduced motion enabled the outline identifies the choice.

## 4. Add integrations one at a time

| Integration | Start here | Experiment |
| --- | --- | --- |
| Translations | [i18n](../src/services/i18n/ARCHITECTURE.md) | Find a Hub label by its key. Switch languages and watch the same component render new text. |
| Save parsing | [adapter](../src/services/pkhex/adapter.ts) | Compare [fixture data](../src/services/pkhex/mockBackend.ts) with [PKHeX WASM](../src/services/pkhex/pkhexWasmBackend.ts). Both implement [the backend interface](../src/services/pkhex/backend.ts). |
| Persistence | [storage providers](../src/services/storage/fileStoreProvider.ts) | Compare [IndexedDB](../src/services/storage/indexedDbFileStore.ts) and [Dropbox](../src/services/storage/dropbox/dropboxFileStore.ts). Trace a failed write with the [fake Dropbox service](../src/services/storage/dropbox/fakeDropbox.ts). |
| Device reads | [StartMenu](../src/pages/hub/StartMenu.tsx) | Find `throwIfAborted`. Use the [hardware tests](../tests/browser/hardware.test.mjs) to see what happens if the chooser or a read finishes after Cancel. |
| Emulator | [Site](../src/Site.tsx) | Find the background call to `prepareMgba`. Follow the same promise in [ArcadePlayer](../src/pages/pokestorage/arcade/ArcadePlayer.tsx). See how `canPlay` lets the cabinet open while [mGBA](../src/services/emulator/mgbaRuntime.ts) loads. Compare the [simulated controller and core](../tests/browser/fixtures/emulator.mjs) with the production interface. |

## 5. Check your reconstruction

Run the smallest relevant test first. Vitest runs TypeScript tests beside the
feature. Node's test runner uses Playwright to drive the app in Chrome.

```sh
npm test -- src/pages/routing.test.ts
node --test --test-name-pattern='Hub → Camp' tests/browser/navigation.test.mjs
```

When deciding where to put a test, start with what can go wrong.

- A [group move](../src/pages/pokestorage/camp/groupMove.test.ts) can target an
  invalid slot. Test the rule directly with small inputs.
- A [save write](../src/pages/pokestorage/arcade/arcadeSync.test.ts) can fail
  while another save is waiting. Test the event sequence and the bytes to retry.
- A [selection change](../src/services/activeGame/activeGame.test.ts) can happen
  during a load. Finish the older request last and check which save is visible.
- The browser can change the URL before React handles Back. Use the
  [Settings journey](../tests/browser/navigation.test.mjs) to check both the
  restored URL and the unsaved field after dismissing the warning.

As an exercise, change your scratch component to read a mode from the URL.
Write a test for an unknown mode, then check that reloading Move, navigating
back, and cancelling a navigation all preserve the expected screen. See
[build and checks](BUILD.md) for the full suite and [the architecture map](../ARCHITECTURE.md)
for other features.
