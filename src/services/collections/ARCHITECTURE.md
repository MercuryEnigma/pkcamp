# Collections service

`collections` (a `CollectionsService`) owns the Lab PC's data: the enabled
collection definitions, their stored results, and the per-collection workspace
(selected entry, search, status filter, and scroll position). It subscribes to
committed `activeGame` changes. Each scan reads only the selected committed save
plus the Camp Sites, replaces matches from those sources, and keeps matches and
ownership history from other games. Unreadable Camp positions are retained.
Results persist through the storage provider (`putCollectionResult`).

The app shell starts provider hydration when a game is selected or the player
continues without a save. Definitions and cached progress can load while PKHeX
prepares the committed game and Camp. The service keeps one snapshot for the
active provider across Hub, Camp, and Lab navigation.

PC and Lab Settings read the same snapshot through `useCollections` and
reuse cached results on navigation. Collection edits use the service's
provider queue, so they update the snapshot in order with scans. A history
clear removes the stored result and leaves it empty until PC needs it or a
committed source changes.

```mermaid
flowchart LR
  Shell["Campsite selects a provider"] --> Load["load definitions + saved results"]
  Load --> Snapshot["snapshot"]
  Active["activeGame readiness + commits"] --> Scan["scan selected save + Camp Sites"]
  Scan --> Merge["merge with other games' matches + history"]
  Merge --> Storage["storage<br/>putCollectionResult"]
  Merge --> Snapshot --> PC["Lab PC<br/>useCollections"]
  Snapshot --> Settings["Lab Settings<br/>useCollections"]
  PC --> Workspace["openCollection · setEnabled · updateWorkspace"]
```
