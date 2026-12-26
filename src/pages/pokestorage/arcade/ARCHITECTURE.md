# Arcade architecture

Arcade is its own static entry (`arcade/index.html` → `playerMain.tsx`) because
the threaded mGBA runtime needs cross-origin isolation, which would block the
main app's external sprite hosts. `playerMain` validates `?game=` and opens
`ArcadePicker`. By default it resolves the current active adventure and opens Play.
`mode=adventure` keeps the picker open and `mode=trade` opens `ArcadeTrade`. Trainer and hack links retain their own selection rules. A launch URL with `run` enables the scoped
`arcade/isolation-sw.js` worker, reloading once if needed, before mounting
`ArcadePlayer`. Both views use `SitePage` from Hub. The picker also uses
`Panel`, `OptionGroup`, and `Dialog` from Hub. The player reads the selected
adventure's ROM and save, checks the ROM with `assertArcadeRomMatchesGame`, and
boots it with `startMgbaSession` from the emulator service.

Both views sit in one `ArcadeCabinet`, an electric arcade machine: dark
laminate with a lit T-molding, a backlit marquee titled with the adventure's
original trainer and game (`marqueeTitle`; decorative, `aria-hidden`), a dark
CRT whose rim glows blue, and two lit coin slots. The screen maps the Camp
tokens onto `--cab-*` so panels and buttons render flat and light-on-dark.
Nothing animates when a page opens. When the player chooses an adventure, the
picker loads it into the cabinet while the selection saves: its cartridge drops
into a slot in the marquee, the marquee lights with the chosen adventure's
title, and the screen dims before the player opens with that same title.
Automatic launches (trainer and hack links) and reduced motion skip it. The
cabinet is a flex column with no containment or transforms, so the TV and
full-screen views can still fix the display to the viewport. Narrow screens
drop the coin door and short ones the marquee.

The cabinet's base works like the Lab's footer: Controls and Skins at the
bottom left, Menu at the bottom right (player only). Each opens its page on
the screen; pressing the open page's button again closes it, and every page
has a ✕ at its top right. In the player these are views of `ArcadeMenu`, whose
main view no longer lists Controls or Skins; in the picker they are
`CabinetPage`s holding the same settings as Lab Settings → Arcade.

A cover (`skins/covers/`, chosen on Skins and kept in `localStorage`) is the
screen's background: a small two-colour tile of horizontal rows, each row
facing the other way from the one above (→ then ←) with its motif offset by
half a step. Ruby and Emerald chain their rings with a line through each row,
and Sapphire's markings face each other in pairs, like fins. Until the player
picks one, each game wears its own cover (FireRed Crimson Red, LeafGreen Pine
Green); there is no plain default. In Play it runs at full strength around the skin's black
screen, whose buttons stay on it. Behind pages the screen's colour tints it so text on it stays legible;
rows and buttons keep their solid plates. The tiles are art, so their colours
are literals in the SVGs rather than theme tokens.

`ArcadeModes` offers four modes: Adventure, Play, TV Mode and Trade. TV Mode needs a
controller (Bluetooth or USB; the Gamepad API cannot tell them apart). With one
connected, choosing it goes full screen from that click. Without one, the
player pauses any running game and shows a pairing panel over the whole
screen; a controller connecting enters TV Mode and starts or resumes play.
Fullscreen needs a click or key press, which a controller button is not, so a
mode entered that way fills the viewport and its bar offers Full screen. The
picker opens TV Mode with a one-time `mode=tv` run link, which the player drops
from the URL. TV Mode is not in `ArcadeMenu`.

Trade is Camp's trade (`TradePanel` → `useTradeSession`) staged on the
cabinet's screen like a PC box: the box or partner list runs the full height on
the left, and a side column holds the step rail, a card for each side's
Pokémon and the step's action. One step at a time, the player offers a
Pokémon from the active adventure's boxes (`SaveSelectionPanel`), chooses a
partner from an `arcade-menu-item` list (`tradeSources`), then trades with that
partner's `TradeSidePanel`, whose source select is replaced by the partner's
name.
End trade starts a fresh session on the offer step. A trade writes the stored
save directly, so it never runs beside a game: it opens on the unisolated page
(no `run`), and the player's Trade button leaves through the same exit guard as
Adventure. That page mounts its own `PkHexProvider` and navigation guards. ROM
hacks cannot trade; Trade needs no ROM.

Arcade and Lab Settings share one active adventure per game and provider.
The picker waits for selection to persist before navigation. A failed selection
clears both animation timers so the player can retry. Direct run links
also select the adventure before loading files. Starting mGBA records play
time and pins the ROM without changing selection. Save writes always target
the running adventure, even if another tab selects a different one.

When mGBA reports a save, the player waits for it to settle and keeps it only if
`checkGen3Save` finds a complete newest slot. `arcadeSync` then writes one save
at a time to the provider captured at startup, compares Camp's save with its
baseline first, and reports Saving, Saved, Retry, or conflict; exit, restart,
file replacement, and provider changes are guarded until it has nothing
unsynced. `ArcadeMenu` (Menu, Controls, Skins, Advanced file tools) and
`PlayerDialogs` pause the game. While a page is open, the stage and mode
buttons are inert so Play cannot resume the game behind a confirmation.
`PokedexGuide` shows `guide` data with the `guide/` species views.

`useArcadeGamepad` polls the connected controller. Entering TV Mode, losing
focus or reconnecting clears held buttons and waits for neutral input.
Other input comes from `useGbaInput` (keyboard, with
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
  Entry -- "mode=trade" --> Trade["ArcadeTrade<br/>TradePanel → useTradeSession"]
  Trade --> Storage
  Player --> Storage["storage<br/>getRom · getSave"]
  Player --> Session["emulator<br/>startMgbaSession"]
  Session -- "save updated" --> Check["checkGen3Save"] --> Sync["arcadeSync<br/>baseline check → putSave"]
  Sync --> Storage
  Input["useGbaInput · keyBindings<br/>skins/delta controller"] --> Session
  Player --> Menu["ArcadeMenu · PlayerDialogs<br/>KeyBindingEditor · SkinManager"]
  Player --> Guide["PokedexGuide → guide"]
```
