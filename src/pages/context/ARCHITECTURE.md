# Application providers

`Site` mounts `PkHexProvider` around `NavigationProvider` and then `Campsite`.
`useZoneEntry` decides which destinations need a save and collections.
`Site` starts PKHeX immediately. `useAdventureServices` matches the selected
adventure and commit to the loaded save. The provider subscribes to the
runtime's adapter, loading and error state. Screens and scans each own
and dispose their parsed `SaveGame` objects.

`usePreload` starts a stable loader on mount. The title and each zone
can read the resulting module immediately when available. Each loader
has its own retry action, so a failed Arcade download leaves Camp and
Lab available.

Navigation has one application registry. Screen hooks register dirty state or
active tasks, Back/Dropbox/replacement actions consult it, and one
`beforeunload` listener warns on browser exit. `NavigationScopeProvider`
suspends guards in preserved hidden Lab screens. Acceptance permits leaving;
it does not roll back persisted or physical-device writes.

```mermaid
flowchart TB
  App["Site"] --> PK["PkHexProvider<br/>subscribe to pkhexRuntime"]
  PK --> Context["PkHexContext<br/>usePkHex"]
  PK --> Nav["NavigationProvider<br/>useNavigationGuards · beforeUnload"]
  Nav --> Register["NavigationGuardProvider<br/>useNavigationGuard"]
  Nav --> Actions["NavigationActionsProvider<br/>useConfirmNavigation · confirmNavigation"]
  Register --> Scope["NavigationScopeProvider<br/>visible / hidden Lab"]
  Context & Actions & Scope --> Pages["Campsite → Hub / Camp / Lab / Arcade"]
```
