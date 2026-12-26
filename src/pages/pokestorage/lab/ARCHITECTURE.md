# Lab architecture

`LabMain` is route-driven (`/lab/?mode=`) and opens Collections by default.
The right-hand menu switches between Collections, Pokédex, Filter, Settings and
Transporter GB. `LabScreen` supplies the shared PC casing, screen and footer for
every mode. The footer opens Research Tools and Patch Notes and marks the one on
screen. Research Tools leads to Mystery Gifts, Cartridge Saves and the ROM and
BIOS dumps, which link and go Back to it. The site header always reads Lab.
Every screen opens with `PcScreenHeader`: an optional back link, the screen
title and caption, an optional readout, and one bottom rule. The rule is a
progress meter, a `PcTabs` strip for screens with sibling views (Settings, the
tools, a Pokédex entry) or a plain line. Red segmented `OptionGroup`s are
reserved for choices and filters inside a screen. In the Pokédex grid a Poké
Ball marks a registered entry (grey once no source holds it) and the Camp tent
beside it marks one Visiting: a match that opens in Camp.

`Campsite` passes the resolved Lab route and retains it during a Camp visit.
`LabSettings` reads its active tab from the route. The form panel owns draft
edits through `useSettingsForm` and only loads backup data on Backup & Restore.
Hardware tools own their task state. `LabHardware` checks device availability
and releases the GB-Link session when leaving the hardware area.

`LabMain` owns the current collection screen so the mode bubble and Back
button follow the selection. `CollectionView` owns temporary filters and the
builder draft.
The `collections` service retains collection workspaces and rescans committed
saves and Camp Sites when `activeGame` publishes changes. `PokemonView` gets
reference material from `guide`. Storage providers own durable data and the
shared PKHeX runtime handles save parsing. Visiting a source location keeps
the Lab mounted with its navigation guards suspended so Back returns to the
same entry.

Research Tools opens saves, dumps, Mystery Gifts, and transporter workspaces.
`GbLinkTaskPanel` and `gbLinkTask` share task presentation, instructions,
errors, and cartridge metadata capture. Save/ROM/BIOS downloads stay local;
restore stores the original save as the Cabin's hardware backup. Gift services
own GBA/ESP32 sessions, and transporter services provide optional backups and
verified multiboot launch. Active work uses navigation guards, abort signals,
and exclusive device leases. Each GB-Link task, and each finished GBA gift
group, releases the device when it ends; the next one reconnects to the
permitted GB-Link without the chooser. Leaving Research Tools also releases it.

```mermaid
flowchart TB
  Lab["LabMain"] --> PC["PC: CollectionView"]
  PC --> Service["collections service"]
  Active["activeGame commits"] --> Service
  Service --> Storage["StorageProvider: definitions, sources, results"]
  PC --> Guide["PokemonView Reference tab → guide"]
  Lab --> Shared["Shared Settings"]
  Shared --> Firmware["GB-Link firmware updater"]
  Lab --> Tools["Research Tools"]
  Tools --> Tasks["Save/dump/transporter tasks"]
  Tasks --> Device["Shared GB-Link + exclusive lease"]
  Tasks --> Local["Local downloads / pre-write backup"]
  Tools --> Gifts["Mystery Gift services → GB-Link / ESP32"]
```
