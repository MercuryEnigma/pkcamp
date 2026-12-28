# PkCamp Arcade Adventures implementation plan

The current [Arcade architecture](ARCHITECTURE.md) supersedes the historical
picker and isolation plan below. All modes now share the site runtime.

**Scope update:** The Hackdex catalog and patching proposals below have been superseded by the [uploaded ROM flow](../../../services/hackdex/ARCHITECTURE.md).

Arcade opens on the adventure picker with the active run highlighted. Playing a
run makes it active for that game, and Camp, Lab, and the guide follow the
active run. **Lab Settings → Adventures** can select a different run until the
next successful launch. An explicit URL can resume a save by trainer name or
prepare and launch a Hackdex adventure.

Each adventure is **stock**, running an unmodified ROM, or **hack**, running a
verified Hackdex release. Hack runs play in Arcade but stay out of features that
assume vanilla Gen 3 data (section 3).

## 1. Restructure saves and backups

PkCamp already stores browser-local saves in IndexedDB. Keep IndexedDB and
Dropbox behind the file-store abstraction, with the same layout and commit logic
on both providers. Use `localStorage` for lightweight preferences only.
[Storage architecture](../../../services/storage/ARCHITECTURE.md)

```text
saves/<game>/adventures/index.json
saves/<game>/adventures/<adventure-id>/snapshots/<commit-id>.sav
roms/<sha256>.<ext>
```

- **Add a conditional write to `FileStore`.** `readVersioned(path)` returns the
  file and an opaque version, bypassing any session cache.
  `writeIfVersion(path, bytes, expected | 'absent')` reports a conflict when the
  stored version differs. Dropbox maps the version to `rev` and uploads in
  `update` or `add` mode. IndexedDB reads and writes in one readwrite
  transaction. `MemoryFileStore` implements it for tests. Today
  `DropboxFileStore` caches reads for the whole session and always uploads in
  `overwrite` mode, so another device's write can't be detected, and rereading
  an index would return the stale cached copy.
- **Give each adventure a stable ID.** Reserve `original` for the existing save
  and assign UUIDs to new adventures. The versioned per-game index holds the
  active ID and, for each adventure, its kind, display name, base ROM hash,
  last-played time, and save history. A hack adventure also records its pinned
  release, variant, and patched output hash. Each current save records its
  commit ID, timestamp, and trainer name. A new run starts with an empty history
  and can share its ROM with other runs.
- **Store ROMs by hash.** `putRom` keeps one `saves/<game>/<game>.<ext>` and
  deletes any other ROM for that game, so adding a second base revision would
  replace the ROM the original adventure runs on. Store base ROMs at
  `roms/<sha256>.<ext>` and reference them from the index. On adoption, copy the
  legacy per-game ROM there and leave the legacy file in place for older app
  versions. Patched outputs are a local-only IndexedDB cache keyed by output
  hash and are never synced (section 3).
- **Adopt existing saves in place.** Before the first write to **Original
  Adventure**, read its save and history from the existing calendar-day folders.
  On its first adventure-aware write, stage the latest save and previous backup,
  backfill its trainer name, and publish the new index entry. Record a legacy
  fingerprint in the index: the newest day folder and a hash of its
  `current.sav`. Keep older history available from the legacy folders, and
  preserve the original files and hardware backups. Compare the fingerprint on
  each index read. A change means an older open tab, or an older app version on
  another device, wrote to the legacy slot. Expose that save for recovery as a
  separate adventure.
- **Commit the bytes before publishing the index.** Write the immutable `.sav`
  snapshot first, then update the index with `writeIfVersion`. No index entry
  points to the snapshot until that update, so the same two steps are safe on
  both providers. On an index conflict, reread and merge if only another
  adventure or the active selection changed. If the target adventure's save
  changed, keep the pending bytes available for **Download SAV** and show the
  conflict. Retry an uncertain write using the same commit ID. Preserve the
  existing daily recovery behavior per adventure, and clean up superseded
  same-day snapshots after the index stops referencing them. A reader that finds
  a referenced snapshot missing rereads the index once.
  [Dropbox conditional upload behavior](https://dropbox.github.io/dropbox-sdk-js/global.html#FilesUploadArg)
- **Prefetch the new layout.** `prefetchPaths` picks only day folders today. Add
  each game's `adventures/index.json` and its active run's current snapshot, so
  Camp loads from Dropbox stay fast.
- **Update the local-to-Dropbox copy.** Import adventure metadata and history on
  the existing account-copy path. Reuse matching records on retries. Preserve
  divergent local and cloud histories as separate adventures, with the imported
  run labeled **Local copy**. Keep Dropbox's active selection when one already
  exists. Copy base ROMs by hash, and copy saves and metadata for hack
  adventures. Never upload patched outputs; a new device rebuilds or relinks
  them.
- **Make the save target explicit.** Pass `{gameId, adventureId}` to Arcade
  autosave, Camp edits, Lab backups, import, export, and restore.
  `activeGame.select` takes the adventure ID, and `readSecondarySave` reads the
  other game's active run. Capture the provider and adventure at player startup
  so a Lab change in another tab cannot redirect an open player's writes.
  Refresh the active-save view when returning to Camp or Lab.
- **Scope Lab collections to active runs.** A collection scans each game's
  active stock run. Key `LabSettings.sources` and collection results by game and
  adventure, and bump `StoredCollectionResult` to version 3. Version 2 results
  then read as missing and rescan. Include the adventure ID in source links so a
  switch cannot show results from the prior run.

## 2. Resolve trainer and hack URLs

Use `/arcade/?game=emerald&trainer=ASH&hack=pokemon-emerald-legacy` as the
public entry, where `hack` is a Hackdex page slug. Resolve it after the selected
storage provider is ready. Once a run is selected, launch the player with an
internal `run` parameter holding its stable ID. Reloading the player then
returns to that exact run, even if a different save with the same trainer name
becomes newer. Add `trainer`, `hack`, and `run` to `resolveRoute`, `routeHref`,
and the duplicate-parameter check in [routing.ts](../../routing.ts).

| Request                                                     | Behavior                                                                                                                                                                                                                                                                                            |
| ----------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `?game=emerald`                                             | Open the picker. Highlight the Lab selection or most recently played run. For existing data with no play history, highlight **Original Adventure**.                                                                                                                                                 |
| `?game=emerald&trainer=ASH`                                 | Resume the newest committed save with that trainer name among Emerald adventures, using the ROM assigned to the matching run. If there is no match, replace the URL with `?game=emerald` and open the highlighted picker.                                                                           |
| `?game=emerald&hack=pokemon-emerald-legacy`                 | Resume the most recently played Emerald Legacy adventure, using its pinned release. If none exists, prepare the hack, then ask **Start a new Emerald Legacy adventure?** once the matching base ROM and approved patch are available. Confirming creates the run, makes it active, and starts play. |
| `?game=emerald&trainer=ASH&hack=pokemon-emerald-legacy`     | Match the trainer name among Emerald Legacy saves. On a miss, remove only `trainer` and apply the hack-only behavior.                                                                                                                                                                               |
| Unavailable provider, unknown hack, or mismatched base game | Keep the requested run visible. Offer **Retry** for temporary failures, **Back to adventures** for an unknown hack, or an explicit link to the correct base game when known.                                                                                                                        |

- **Read the trainer name without PKHeX.** The player does not load PKHeX. Read
  the name from section 0 of the slot that `checkGen3Save`
  ([gen3SaveSlots.ts](../../../services/emulator/gen3SaveSlots.ts)) selects, and
  decode it with `decodeGen3Text`. Test the result against PKHeX's reading.
  Store the name in the index at each commit, and backfill it once for the
  original adventure during adoption, so a lookup never downloads save bytes.
- **Match trainer names predictably.** Compare case-insensitively after Unicode
  normalization and trimming. Try underscores as spaces only after a literal
  match fails. Break ties by newest save timestamp, then by commit order. For
  the hack-only fallback, use last-played time, falling back to save time for
  imported runs.
- **Retry before giving up.** Treat an unavailable Dropbox read as retryable.
  Strip `trainer` only after a completed lookup establishes a miss. A trainer
  link selects a saved run and leaves the in-game trainer name to the player.
- **Keep the picker out of isolation.** Patch preparation also stays outside the
  player's cross-origin isolation, and the picker skips `enableIsolation`.
  Update `isolation-sw.js` to add isolation headers to navigations only when the
  URL has `run`. Non-navigation responses keep today's headers. Fetch only the
  selected save and ROM when launching. Use the existing unsaved-progress guard
  when returning to the picker. [Arcade runtime architecture](ARCHITECTURE.md)

## 3. Integrate Hackdex and prepare ROMs locally

Hackdex's patch-ID download route checks release visibility and the hack's
download permission. It then returns a 302 to a download worker URL or to a
presigned storage URL that expires after five minutes. Callers don't need to
sign in when the creator allows downloads:

- `None`: patcher-only.
- `Current`: only the current release, or the creator's patcher selection.
- `All`: every published release.

A Hackdex page slug identifies a project. **Automatic patching depends on
confirming a supported browser integration with Hackdex.** The metadata
response, the redirect, and the final download host all need CORS access for
PkCamp.
[Hackdex patch route](https://github.com/Hackdex-App/hackdex-website/blob/main/src/app/api/patches/%5Bid%5D/download/route.ts)
·
[Download permission implementation](https://github.com/Hackdex-App/hackdex-website/blob/main/src/app/hack/%5Bslug%5D/actions.ts)

1. **Agree on two operations.** `resolveHack(slug)` returns the canonical page,
   creator, platform, base ROM identifiers, and published release and variant
   IDs. `requestPatch(releaseId, variantId)` returns the format and a
   short-lived authorized URL, or an availability status. Hackdex identifies
   base ROMs by CRC32 and SHA-1, so PkCamp matches on SHA-1. Request the patch
   right before downloading, and request again if the URL has expired. Ask
   Hackdex to allow the deployed PkCamp origin, keep enforcing creator
   permissions on each download, and count PkCamp downloads alongside patcher
   downloads. Send only hack and release identifiers.
   [Hackdex base ROM identifiers](https://github.com/Hackdex-App/hackdex-website/blob/main/src/data/baseRoms.ts)
2. **Verify each release and variant in two tiers.**
   - **Playable:** boots in mGBA, makes an in-game save that `checkGen3Save`
     accepts, reads the trainer name, and resumes that save. Without the
     validator passing, autosave never syncs. Adventures and trainer links need
     only this tier.
   - **Inspectable:** PkCamp's bundled PKHeX also reads the party and boxes
     correctly.

   The pilot is
   [Pokémon Emerald Legacy](https://www.hackdex.app/hack/pokemon-emerald-legacy),
   a fix-and-improve hack built on the Emerald disassembly. Before starting,
   confirm from its Hackdex page:
   - the required base ROM and its SHA-1
   - the latest release
   - the patch format
   - the download permission

   A community PKHeX fork exists for Legacy, so plan to ship it as Playable.
   Promote it only if bundled PKHeX passes the round trip.

3. **Keep hack runs out of vanilla-only features.**

   | Feature                                                        | Hack run in the pilot                                                                                           |
   | -------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
   | Arcade player                                                  | Plays it. Checks the ROM against the verified output hash instead of the header game code.                      |
   | Camp                                                           | Read-only party and boxes when the release is Inspectable. Otherwise only the run's name, with no Pokémon data. |
   | Lab collections                                                | Excluded.                                                                                                       |
   | Pokédex guide and species pages                                | Off. The guide reads vanilla ROM offsets and keeps one `pokedex.json` per game.                                 |
   | Trades, cartridge write and restore, Mystery Gift, Transporter | Blocked.                                                                                                        |

4. **Prepare on the device.** For a fresh run, prefer Hackdex's default release
   and variant when it's verified, downloadable, and matches the player's base
   ROM. Otherwise choose the newest verified, permitted release with a matching
   base. Check the base ROM's SHA-1, apply BPS or xdelta in a cancellable
   worker, and verify the patched output against the tested release checksum.
   Request `navigator.storage.persist()`, then cache the verified output by hash
   in IndexedDB. Pin the adventure to that release and output hash.
5. **Make retries safe.** Show **Choose base ROM** if the required revision is
   missing, and continue after a match. A chosen base ROM is stored by hash and
   leaves the original adventure's ROM untouched. Create the adventure only
   after output verification and the player's confirmation. Recheck the index on
   commit, so refreshing or opening the same hack link in two tabs reuses the
   run that link created. The explicit **New adventure** action can still create
   multiple runs of the same hack.
6. **Ship a working fallback.** Offer **Open on Hackdex → Import patched ROM**
   while the handoff is being arranged and for patcher-only releases. Match the
   import to the verified output hash. Under `Current`, a pinned release stops
   downloading as soon as the creator publishes a newer one, so relinking is the
   normal path on a new device. Offer to relink the exact patched ROM and keep
   its save.

## 4. Build the desktop and mobile flows

- **Arcade picker.** On desktop, show the active run first with a prominent
  **Resume**, followed by the other runs with their trainer name, ROM or hack
  version, and last-played date. On mobile, stack the same rows with full-width
  actions and 44 px touch targets. Show **Play** for a run without a first save
  and **New adventure** as the primary action in an empty picker.
- **New adventure.** Use a dialog on desktop and a full-height step on narrow
  screens. Offer **Use original ROM** and **Choose a Hackdex patch**. Show the
  patch list and release details side by side on desktop and as successive
  screens on mobile. Preserve the entered name and selected release when going
  back. Keep progress, cancel, and retry visible without blocking the main
  thread.
- **Player, Camp, and Lab.** Show the adventure name in the player header and
  pause menu, with **Back to adventures** using the save guard. Camp and Lab
  headers show the active adventure with a switcher. Lab Settings → Adventures
  gets a game picker, an adventure picker, and **Set as active**, with
  confirmation before discarding dirty Camp work. Preserve the existing portrait
  and landscape controller layouts. When a deep link resumes an existing run and
  the browser needs a gesture for audio, show the normal Play control. For a new
  run, the start confirmation is that gesture.

## 5. Rollout and release checks

1. **Storage and stock adventures first.**
   - Run one conditional-write conformance suite against `MemoryFileStore`,
     IndexedDB, and the Dropbox fake: two writers, a stale version, a retry with
     the same commit ID, and a snapshot missing after cleanup.
   - Test legacy and mixed-format accounts, daily history, a legacy fingerprint
     changing after adoption, interrupted uploads, two tabs saving the same run,
     independent runs saving concurrently, and a local-to-Dropbox import that
     runs twice without changes.
   - Confirm that the original and two new runs can each save, resume, export,
     and restore independently.
2. **Picker and URL resolution next.**
   - Cover duplicate trainer names, Unicode and encoded names, duplicate
     parameters, unmatched redirects, provider outages, Lab overrides, and
     reloads that stay pinned to the same run.
   - Run production-browser checks for first-visit isolation, Back, keyboard
     focus, and narrow layouts.
   - Verify on real iOS Safari and Android Chrome in portrait and landscape,
     alongside desktop.
3. **Verified imports, then automatic patching.**
   - Run the Emerald Legacy round trip to settle Playable versus Inspectable.
   - Confirm a hack run can't reach the guide, collections, trades, cartridge
     write, Mystery Gift, or Transporter.
   - Test approved, `Current`, and patcher-only releases, relinking after a
     newer release, expired download URLs, wrong ROM revisions, checksum
     failures, cancelled patches, and the same link opened twice.
   - Confirm the partner handoff on the deployed origin before enabling
     automatic patching. Keep that feature independently disableable while saved
     adventures remain playable from a verified local ROM.
