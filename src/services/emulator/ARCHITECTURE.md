# Emulator service

`enableIsolation` prepares the document for threaded WASM before React mounts.
As soon as Site mounts, `prepareMgba` loads `@thenick775/mgba-wasm` from `mgba/`.
One promise shares the 256 MiB heap, workers and canvas across all routes.
Preparation disables the module's default keyboard handling and leaves game
input to the player. `startMgbaSession` boots a ROM
and save in memory, and the returned `MgbaSession` controls pause, reset,
buttons, speed, volume, and save reads. `gbaRom` reads the cartridge game code
and checks a ROM against the selected game. `gen3SaveSlots.checkGen3Save`
refuses snapshots taken mid-save, so only a complete, settled in-game save
reaches storage. `GbaInputTracker` merges keyboard and multiple pointers,
releasing a button only when every source has let go.

Save synchronization (`arcadeSync`), controls, and skins stay in
`pages/pokestorage/arcade/`; they call this service and the storage provider.

```mermaid
flowchart LR
  Player["ArcadePlayer"] --> Rom["gbaRom<br/>assertArcadeRomMatchesGame"]
  Player --> Session["startMgbaSession → MgbaSession"]
  Site["Site → prepareMgba"] --> WASM["mgba/mgba.js + wasm"]
  Session --> WASM
  Session -- "save updated" --> Check["checkGen3Save"] --> Sync["arcadeSync → storage"]
  Input["keyboard · touch · skin"] --> Tracker["GbaInputTracker"] --> Session
```
