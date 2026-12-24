# Arcade architecture

Arcade is its own static entry (`arcade/index.html` → `playerMain.tsx`) because
the threaded mGBA runtime needs cross-origin isolation, which would block the
main app's external sprite hosts. `playerMain` validates `?game=` and opens
`ArcadePicker`. A launch URL with `run` enables the scoped
`arcade/isolation-sw.js` worker, reloading once if needed, before mounting
`ArcadePlayer`. Both views use `SitePage` from Hub. The picker also uses
`Panel`, `OptionGroup`, and `Dialog` from Hub. The player reads the selected
adventure's ROM and save, checks the ROM with `assertArcadeRomMatchesGame`, and
boots it with `startMgbaSession` from the emulator service.

Arcade and Lab Settings share one active adventure per game and provider.
The picker waits for selection to persist before navigation. Direct run links
also select the adventure before loading files. Starting mGBA records play
time and pins the ROM without changing selection. Save writes always target
the running adventure, even if another tab selects a different one.

When mGBA reports a save, the player waits for it to settle and keeps it only if
`checkGen3Save` finds a complete newest slot. `arcadeSync` then writes one save
at a time to the provider captured at startup, compares Camp's save with its
baseline first, and reports Saving, Saved, Retry, or conflict; exit, restart,
file replacement, and provider changes are guarded until it has nothing
unsynced. `ArcadeMenu` (Controls, Skins, Advanced file tools) and
`PlayerDialogs` pause the game; `PokedexGuide` shows `guide` data with the
`guide/` species views. Input comes from `useGbaInput` (keyboard, with
`keyBindings` in `localStorage`) and the Delta skin controller in
`skins/delta/` (see its [README](skins/delta/README.md)), merged by the
emulator's `GbaInputTracker`. `KeyBindingEditor` and `SkinManager` are shared
with Lab Settings → Arcade. Private ROMs, saves, and browser output are never
committed. [ARCADE_ZONE_PLAN.md](../../../../docs/ARCADE_ZONE_PLAN.md) holds
product intent and [ARCADE_RUNTIME.md](../../../../docs/ARCADE_RUNTIME.md)
holds verification evidence.

```mermaid
flowchart TB
  Entry["arcade/?game= → playerMain"] --> Picker["ArcadePicker · SitePage"]
  Picker -- "launch with run" --> Iso["enableIsolation<br/>isolation-sw.js"]
  Iso --> Player["ArcadePlayer · SitePage"]
  Player --> Storage["storage<br/>getRom · getSave"]
  Player --> Session["emulator<br/>startMgbaSession"]
  Session -- "save updated" --> Check["checkGen3Save"] --> Sync["arcadeSync<br/>baseline check → putSave"]
  Sync --> Storage
  Input["useGbaInput · keyBindings<br/>skins/delta controller"] --> Session
  Player --> Menu["ArcadeMenu · PlayerDialogs<br/>KeyBindingEditor · SkinManager"]
  Player --> Guide["PokedexGuide → guide"]
```
