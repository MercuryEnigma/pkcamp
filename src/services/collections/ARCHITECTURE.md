# Collections service

`collections` (a `CollectionsService`) owns the Lab PC's data: the enabled
collection definitions, their stored results, and the per-collection workspace
(selected entry, search, status filter, and scroll position). It subscribes to
committed `activeGame` changes. Each scan reads only the selected committed save
plus the Camp Sites, replaces matches from those sources, and keeps matches from other
saved adventures, including those for the same game. When a game has other
cached adventures, the scan checks its index and drops discarded saves. Unreadable Camp positions are retained.
Results persist through the storage provider (`putCollectionResult`).

Every entry uses the same evaluator. A star or checklist selection adds an
entry constrained by the PK3 PID, original trainer ID (`id`), secret ID
(`sid`), origin game (`origin`), met location and met level. Older four-field entries continue to match until removed and added again. Clones share one entry and each matching
location is retained. Shedinja keeps Nincada's identity, so it and the
evolved Ninjask count as clones. Eggs cannot be added: hatching rewrites their
met location (and the trainer of a traded Egg). The editable Favorites
definition uses the reserved `pkcamp-favorites` ID. Other built-ins stay
read-only.

The service holds only committed collections. Each page that edits them (Camp,
the PC and the Storage settings table) keeps its own unsaved edits in React
state through `useCollectionEdits`: new or changed definitions, and saved
collections to delete. The pure functions in `edits.ts` produce each new
batch. `collections.preview` applies a page's batch to the committed snapshot
and evaluates edited collections against the cached scans; components inside
the page read that view through `useCollectionView`. Save hands the batch to
`collections.saveEdits`, which writes deletions and then definitions through
the provider queue, reports each successful write so a retry sends only the
rest, and resolves once the saved collections' results are current. Discard,
or leaving the page, drops the batch. Collection edits never modify Pokémon or
game save bytes. Uploads, clearing history and deleting every collection still
apply at once.

The cached scan belongs to one provider and is replaced on adventure selection.
Game and Camp commits refresh their respective sources. Previewing an edit
reuses the existing scans without reopening the save in PKHeX, and background
scans only ever see committed definitions.

The National Pokédex keeps the existing `gen3-living-dex` storage ID. Owned
and previously owned entries each count once toward registration. Individual
entries retain a last-known display snapshot without a location, so an absent
Pokémon cannot be opened as a current match.

The app shell starts provider hydration as soon as the storage session is
ready. Definitions and cached progress can load on the title screen.
Selecting a game or continuing without one supplies the data for the first
scan. The service keeps one snapshot for the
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
