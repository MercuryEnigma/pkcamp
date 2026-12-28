# Storage architecture

`StorageProvider` persists opaque saves, ROMs, Camp Sites, settings, collection
results, and Lab data. The active `storage` facade selects a provider and wraps
it with `shareStorageLoads`; both local IndexedDB and Dropbox use the same
`FileStoreProvider` layout. Saves use calendar-day current/previous files,
hardware backups remain separate, and Camp positions remain stable.

Once storage connects, `useHubStartup` starts `provider.prefetch()`.
Dropbox uses its bounded file queue. Local storage warms individual Camp
files and reads the current manifest on entry. A position change uses the
new layout, and a changed file hash triggers a new read. The cartridge
menu also prepares one immutable save snapshot per game. AdventureStore
checks the current index before reusing bytes and gives each caller a copy.
An unsuccessful preload leaves the normal read available.

Overlapping save/Camp/settings/prefetch requests share I/O but return cloned
results. Each successful save or Camp write or removal notifies
`subscribeDataChanges` listeners, which keep Lab collections current. Completed save/Camp reads are not cached by this wrapper; settings
retain an observable snapshot per provider. Successful preference writes
publish changes, failures retain prior settings, and versions reject stale
responses. Writes detach affected pending reads; callers still discard obsolete
results. This is neither multi-device conflict resolution nor a cross-file
transaction; unreachable providers do not redirect writes to local storage.

```mermaid
flowchart TB
  Facade["ActiveStorage<br/>use · subscribe · current"] --> Shared["shareStorageLoads / SharedLoads<br/>read · invalidate · settingsSnapshot · subscribeSettings · subscribeDataChanges"]
  Shared --> Provider["StorageProvider / FileStoreProvider<br/>getSave · putSave · getCamp · saveCamp<br/>getSettings · saveSettings · collection/Lab methods"]
  Provider --> Files["FileStore<br/>read · write · delete · list · prefetch"]
  Files --> Local["IndexedDbFileStore"]
  Files --> Cloud["DropboxFileStore"]
  Files --> Memory["MemoryFileStore"]
```
