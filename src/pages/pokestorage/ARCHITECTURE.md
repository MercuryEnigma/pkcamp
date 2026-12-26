# Camp architecture

`Campsite` preserves the Lab entry only during its Camp visit. Back returns to
that entry. Open Map always leads to the Hub.
The URL selects Summary (`mode=summary`, the default), Move (`move`), Group
(`group`) or Trade (`trade`). Back returns to Summary before leaving Camp.
Move and Group keep the right grid's save or Camp Site selection in local
state. Older `mode=campsite` links open Summary on a Camp Site.
`StorageGrid` draws one box, party, or Camp Site. The right-hand
`ToolSelector` holds Summary, Move, Group, Trade and More. Hover or focus
reveals their labels over the panel. Save stays below the left grid.
`PokemonDetails` shows the selected Pokémon. On
phones (narrow, or short in landscape) `CampPage` shows one grid that pages
through the boxes, the party, then the Camp Sites; picks survive paging so
moves cross boxes, and the summary slides in over the grid. Every
move, group move, and Camp Site swap is a draft in `activeGame` until Save
calls `commitDraft`; party slots are view-only, and leaving with a draft asks
first, then discards it. Trades go through `useTradeSession` and the
`tradeDevice` service, which still write storage directly, so `CampPage`
reloads `activeGame` after a trade.

Trade fixes the left grid to the active adventure and uses a source selector
in the right grid's title. Arcade Trade reuses `TradePanel` one step at a time. Search and Filter keep criteria and paged results
on the right. Selecting a result reveals its slot on the left. Summary's
Collections button swaps the details for the `CollectionMembership` checklist
on the right; it follows the selected Pokémon until one that cannot join a
collection (an Egg) is picked. Lab's Pokémon view keeps it in a dialog. Sort
uses the same right panel for box selection and rules, with a live preview of
the chosen box on the left. On phones these paired panels stack vertically.

This folder also holds modules shared with Hub, Lab, and Arcade until they move
to `features/`/`shared/`: storage hooks (`useStorage`: provider, settings,
sprite resolver, theme), the navigation guard registry, Settings sections and
`useSettingsForm`, GB-Link task and firmware panels, `DropboxBadge`, sprite and
game display helpers, and the species reference views in `guide/` used by
the Arcade Guide and the Lab PC. [PLAN.md](PLAN.md) holds product intent and
[ROADMAP.md](ROADMAP.md) holds task status.

```mermaid
flowchart TB
  Route["/camp/?game= · mode="] --> Camp["CampPage"]
  Camp --> Grid["StorageGrid · ToolSelector · PokemonDetails"]
  Camp -- "move / campsite" --> Drafts["activeGame drafts<br/>movePokemon · moveCampPokemon · commitDraft"]
  Camp -- "trade" --> Trade["TradePanel → useTradeSession<br/>TradeSidePanel · TradeSelectionPanels"]
  Trade --> Device["tradeDevice<br/>runTrade · revertTrade → storage"]
  Trade -. "onTraded: reload" .-> Drafts
  Camp --> Guard["useNavigationGuard"]
```
