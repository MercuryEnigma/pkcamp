# Camp Zone product plan

Camp is the safe workspace for bringing Pokémon and saves into pkCamp,
inspecting/organizing them, and deliberately sending validated data to another
activity, backup, or device. It supplies committed data to Lab research and
future emulator activities. It does not define the economy, Safari/Pelago
gameplay, or collection rules. See the [site plan](../../../PLAN.md) for those
zones and the [Camp checklist](ROADMAP.md) for task status.

## Lodges and Cabins

Players choose a platform-era lodge, a supported game Cabin, or Camp Sites.
The roster names games through Gen 9, while formats should become usable only
after their parser, writer, and UI behavior are verified. Gen 3 is the initial
scope. Each game identifier names one active save and ROM slot; filenames must
not create implicit profiles. Multiple profiles and ROM-hack variants require
a separate design.

## Inspection and editing

A Cabin should show positional parties/boxes and the identity, trainer, moves,
stats, ribbons, forms, shiny/egg, item, and ability information the adapter can
reliably provide. View selects details, Move swaps supported individual box or
Camp entries, and Group preserves rectangular selections including empty
positions. Parties remain view-only until legality and capacity rules are
designed. Unsupported edits must stay unavailable rather than guessing.

Manual imports and movement create working copies. Game and Camp edits have
independent Save actions, with clear dirty indicators and navigation/page-exit
protection. Export serializes through the adapter. Corrupt or mismatched input
must not silently replace valid data, and every loaded WASM editor needs an
explicit owner and cleanup lifecycle.

### Search, filter, and sort

Search and Filter share one attribute picker. Search, Filter, and Sort open
from a **⋯** menu beside Trade, keeping the grids free of extra controls. When
the Cabin's boxes and Camp Sites are both on screen, the menu groups its
actions by storage area. Scope the results to the storage chosen, either the
current Cabin's boxes or Camp Sites. Show the active criteria above the grid
and provide one action to clear them.

#### Interface references

- **Pokémon HOME** uses named fields in Search on mobile, with a Detailed
  Settings section, and opens Filters from the Pokémon List on Switch.
  [Pokémon HOME search help](https://app-ph.pokemon-support.com/hc/en-us/articles/360052723552--I-have-moved-my-Pok%C3%A9mon-from-Pok%C3%A9mon-Bank-to-Pok%C3%A9mon-HOME-but-I-can-t-find-them)
  [Pokémon HOME Detailed Settings](https://support.pokemon.com/hc/en-us/articles/360052040031-After-transferring-Pok%C3%A9mon-from-Pok%C3%A9mon-GO-to-Pok%C3%A9mon-HOME-I-selected-to-receive-the-Pok%C3%A9mon-in-Pok%C3%A9mon-HOME-but-I-m-unable-to-find-them-in-my-Boxes-What-should-I-do)
- **Pokémon Bank** opens storage filtering from List and names fields such as
  Pokémon species, gender, and type.
  [Pokémon Bank manual](https://csassets.nintendo.com/noaext/image/private/t_KA_PDF/manual-3DS-pokemon-bank-en?_a=DATAg1AAZAA0#page=20)
- **Pokémon Stadium** starts its list with box selection and offers grouping
  by type or move. Stadium 2's list also sorts by OT and ID.
  [Pokémon Stadium manual](https://pkproject.net/juegos/manual/manual-N64-Pokemon-Stadium-EN.pdf#page=13)
  [Pokémon Stadium 2 manual](https://www.videogamemanual.com/n64/Pokemon%20Stadium%202%20%28USA%29.pdf#page=14)
- **Main-series Boxes** put Search alongside box navigation. Scarlet and
  Violet use familiar field names such as Type, moves, and Ability. X and Y
  also support box searches by species, type, and known moves.
  [Nintendo's Scarlet and Violet guide](https://www.nintendo.com/en-gb/News/2022/November/12-spoiler-free-tips-to-kickstart-your-Pokemon-Scarlet-Pokemon-Violet-adventure--2302635.html)
  [X and Y search reference](https://www.serebii.net/bank/features.shtml)

Camp presents named fields in Pokémon, Detailed Settings, and Stats tabs.
Focus a field to open its searchable dropdown in place. Game of origin is on
the Pokémon tab, and stat ranges are added from the Stats tab.

- **Search** keeps the current boxes, slot positions, and navigation. Dim
  occupied slots that miss the criteria. Show matching counts in the box
  overview so players can jump to a box with results.
- **Filter** shows matches in the main Camp grid, in box and slot order,
  with 30 results per page and a Filter page number in the box title.
  Selecting a Pokémon shows its source box and slot and offers a jump back
  to storage. Moving Pokémon begins from their actual storage position.
- **Sort** opens the box overview on the Camp page for selecting one or more
  boxes. The sort fields and actions take the place of the usual Camp
  controls. Choose a primary key, an optional tiebreaker, and the direction
  for each. Keep
  original box and slot order when the keys tie. Sorting fills from the first
  slot of the earliest selected box through the selected boxes in order. It
  applies the permutation immediately as one Camp draft operation and returns
  to the Camp view, where the existing Save action commits it. Cancel, Back,
  or Escape leaves Sort without changes. The selected boxes define the full
  scope of the operation.

#### Search and Filter attributes

| Attribute | Picker and match |
| --- | --- |
| Species and form | Find species by display name or National Dex number. Offer its forms as an optional refinement. |
| Nickname | Text contains, ignoring case and accents. |
| Type | Match either type using the Gen 3 type table. |
| Move and ribbon | Match every selected move currently known and every selected ribbon currently held. |
| Level | Inclusive minimum and maximum. |
| Shiny, egg, and gender | Choose shiny or regular, Eggs or Pokémon, and male, female, or genderless. Each criterion is optional. |
| Nature, ability, and held item | Pick named values. Include a **No item** choice for held items. |
| Original Trainer | Match name by text and displayed Trainer ID exactly. |
| Advanced stats | Set inclusive ranges for an individual IV, EV, or battle stat, total IVs, or total EVs. Use the same computed battle stats as the Pokémon summary. |
| Game of origin | Match the recorded PK3 origin. Group Colosseum and XD under their shared origin value and offer **Unknown** when a record has no recognized origin. Show the source slot separately. |
| Capture details | Consider Poké Ball, met location, and met level after the adapter exposes them for supported formats. |

Apply all active categories together. Match every selection for moves and
ribbons, and any selection within other multi-select categories. Use
normalized IDs for species, moves, and ribbons so changing languages preserves
the selections.

#### Sort keys

| Key group | Keys and ordering |
| --- | --- |
| Species and name | National Dex number, with form index ordering variants of the same species, species name A–Z, or nickname A–Z. |
| Level and stats | Level, each battle stat, each IV or total IVs, and each EV or total EVs. Compare numbers numerically. |
| Traits | Primary type then secondary type, gender, shiny status, egg status, nature, ability, and held item. |
| Trainer and ribbons | Original Trainer name, displayed Trainer ID, or ribbon count. Specific moves and ribbons belong in the attribute picker. |
| Origin | Group by recorded game of origin, ordered by the displayed game name. |

Start the Sort picker with National Dex number, species name, nickname, and
level. Group the other keys by category. Compare names with the active locale
and place unknown values last in either direction.

Build the attribute picker and matching logic with Search first. Filter then
reuses the same criteria and Pokémon-to-slot references. Build Sort after that
using the box overview for multi-select.

## Camp Sites

Standalone Pokémon live in configurable sites with 30 fixed positions per
site, initially ten sites per generation. Import should prefer the viewed site,
then another empty position; neither import nor resizing should compact data.
Unreadable files still occupy their original positions and should survive
unrelated saves. Shrinking may remove only trailing empty sites. Other file
formats and long-term account identity/provenance need explicit contracts.

## Backups, Dropbox, and appearance

Browser storage and Dropbox must expose the same data model, with account
restore, visible storage status, explicit commits, and manual export recovery.
Unreachable Dropbox should leave unsaved work visible and avoid silent writes
to local storage. Save history, recovery UI, multi-device conflicts, retention,
and limits need further policy. ROM distribution is excluded; persistence
beyond player-selected local ROMs requires a separate decision.

Sprite selection should follow saved preferences across zones and sessions.
Missing variants require honest fallbacks. Shared settings and bounded image
preloading should reduce repeated work without sharing editable Pokémon state.
Production hosting, licensing, attribution, and reproducible asset acquisition
need a defined pipeline.

## Trading and physical devices

The Trading Post should select two compatible sources, preview what moves, and
show device support, permissions, progress, cancellation, and recovery. Stored
trades must target the original selected position and detect changed source
bytes. Device capabilities determine whether received bytes can be returned;
a placeholder must be disclosed when firmware cannot supply them. Reverting
PkCamp writes must never imply undoing a physical-console trade.

Cartridge restores must validate the selected game and preserve the original
cartridge save before overwriting it. GBA ↔ Switch relay is distinct from a
stored-data exchange. Real-device verification is required for each supported
path, including the production deployment; mocked protocol tests alone are
insufficient. Cross-generation transfers and the Transfer Station require
research before implementation.

Hardware setup should feel consistent across Camp and Lab, with short steps,
clear progress, Cancel/Stop controls, and warnings before leaving active work.
Shared Settings should show the installed and latest GB-Link firmware and offer
one action to check and update automatically. Cancellation must stop pending
work safely, while an active firmware write completes without interruption.

## Other-zone handoff and release readiness

Lab should derive research only from committed saves and Camp Sites, provide
source locations, and let players visit those locations without losing their
research context. Emulator handoff must identify the game/save, provide an
explicit export/return path, and stage returned bytes for validation instead
of silently overwriting a backup. Rewards remain separate until a shared
product contract connects them.

Lab's cartridge preservation, gifts, and transfer goals are in the
[Research Tools plan](lab/PLAN.md).

A dependable release requires safe import/inspect/organize/save/export,
account restore, verified emulator handoff, documented hardware paths, and
rebuildable research after commits. Shared UI/layout extraction and unused-code
cleanup should preserve that behavior.
