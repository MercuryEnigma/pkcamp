# Active game service

Each provider's AdventureStore owns one AdventureSelection per base game.
The persisted index determines the active ID. The Arcade picker, Lab settings
and menus subscribe to that same listing. Commits invalidate pending reads,
then notify other documents over BroadcastChannel using only the game ID.
Each document reloads its own provider on notification or resume.

`useAdventureServices` binds the selection to PKHeX, Guide and Collections
for routes that use the editable save. Arcade Play reads the stored bytes
directly. Returning to the Hub checks the latest commit before reusing a save. Guide follows the stock ROM
hash and clears for hacks. The activeGame service owns the editable save
and Camp Sites. It skips PKHeX parsing for incompatible hacks. Collections
subscribes to activeGame and scans after the committed data is available.
A running emulator or explicit PC match stays pinned to its adventure ID.
A selection change waits for a dirty Camp draft to be resolved.

Edits (`movePokemon`, `moveCampPokemon`, `moveSavePokemonToCamp`, group moves,
imports, Camp resizing) change a working copy and mark the snapshot dirty.
`commitDraft` writes the save and Camp separately and reports partial commits;
failed work stays in the draft. Replacing, restoring, or discarding a save, and
reading other games' saves (`readSecondarySave`), also go through the service.
Each committed change is published to `subscribeChanges` listeners, such as
`collections`.

```mermaid
flowchart LR
  Route["AdventureSelection"] --> Services["useAdventureServices"]
  Services --> Guide["Guide"]
  Services --> Select["activeGame.select with PKHeX adapter"]
  Select --> Storage["storage<br/>getSave · getCamp"]
  Select --> Snapshot["committed + draft snapshot"]
  Camp["CampPage"] --> Edits["move · import · resize"] --> Snapshot
  Camp --> Commit["commitDraft"] --> Storage
  Commit --> Changes["subscribeChanges<br/>save · camp · save-discarded"] --> Collections["collections"]
```
