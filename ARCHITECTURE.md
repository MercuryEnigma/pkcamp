# pkCamp architecture

pkCamp is a static React site served under `/pkcamp/`. Five HTML entries let
the browser open any zone directly. Each loads [main.tsx](src/main.tsx).
[App](src/App.tsx) shows the title on a fresh visit to the root while
[Site](src/Site.tsx) mounts the shared providers and prepares mGBA, PKHeX
and the zone modules. A direct link skips the title. Pressing Start reveals
game selection as soon as its own data is ready, even if a zone is still loading.

[Campsite](src/pages/Campsite.tsx) resolves the URL, handles redirects and
chooses the screen. Internal moves use the History API and shared leave
guards. [useZoneEntry](src/pages/context/useZoneEntry.ts) checks readiness on
entry so a later background refresh can leave an editor or game mounted.

| Destination | What must be ready |
| --- | --- |
| Game selection | Storage session, settings and cartridge availability |
| Hub and Camp | PKHeX, the selected adventure and save when present, and Camp Sites |
| Lab collections | The same game data, saved collection results and the pending scan |
| Arcade | The cabinet opens immediately. Playback waits for the ROM, save check and mGBA. Trade needs the editable save. |

Start, cartridge, Camp and Lab choices stay visible while their destination
loads. The selected bubble turns behind its label. Direct links have no previous choice and show a loading message.
For a Lab visit to Camp, the hidden Lab keeps the original entry for Back.

## Further reading

[pages/context](src/pages/context/ARCHITECTURE.md),
[hub](src/pages/hub/ARCHITECTURE.md),
[Camp](src/pages/pokestorage/ARCHITECTURE.md),
[Lab](src/pages/pokestorage/lab/ARCHITECTURE.md),
[Arcade](src/pages/pokestorage/arcade/ARCHITECTURE.md),
[services](src/services/ARCHITECTURE.md), and [build and checks](docs/BUILD.md).

```mermaid
flowchart TB
  Entries["/ · hub/ · camp/ · lab/ · arcade/"] --> App["main → App → Site<br/>PkHexProvider · NavigationProvider"]
  App --> Shell["Campsite<br/>resolveRoute · routeHref"]
  Shell --> Pages["StartMenu · WorldMap · CampPage · LabMain"]
  Shell --> Active["activeGame<br/>save · Camp Sites · drafts"]
  Shell --> Guide["guide<br/>ROM reference data"]
  Active --> Collections["collections<br/>PC scans"]
  Pages --> Active & Collections & Guide
  Active & Guide --> Storage["storage<br/>IndexedDB · Dropbox"]
  App --> Emulator
  Shell --> Arcade["ArcadePage → ArcadePlayer"] --> Emulator["emulator<br/>mGBA WASM"]
  Arcade --> Storage
  Arcade --> Guide
```
