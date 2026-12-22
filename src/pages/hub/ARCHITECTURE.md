# Hub architecture

`Campsite` resolves the validated URL and renders Start, Hub, Camp, or Lab. The
History API navigation provider owns internal route changes and shared leave
guards. Arcade is a separate document that uses the same page frame and controls.

`useHubStartup` waits for the active storage provider and settings, then
preloads only the selected sprite source. Route glue hydrates `activeGame` with
the URL's game and current provider. It clears the selection and returns to
Start when the provider/account changes.

The shared `collections` service listens to committed `activeGame` changes. It
scans the selected committed save and Camp Sites, then merges those source
matches with preserved results from other games. Start does not scan every
save or prefetch the save library.

```mermaid
flowchart TB
  Route["validated URL"] --> Shell["Campsite"]
  Shell --> Startup["useHubStartup<br/>settings · sprites"]
  Shell --> ActiveGame["activeGame<br/>selected save · Camp"]
  ActiveGame --> Collections["collections<br/>incremental scan"]
  Shell --> Start["StartMenu"]
  Shell --> Hub["WorldMap"]
  Start --> Account["DropboxMenu"]
  Account --> Badge["DropboxBadge"]
  Hub --> Page["SitePage"]
  Page --> Header["PageHeader"]
  Page --> Cards["SiteCard · Panel · OptionGroup"]
```

## Page frame and shared components

Every page except Start is `SitePage`: one board that fills the viewport, the
shared `PageHeader` (Back, the game, a diagonal divider into the page name and
the GitHub and Dropbox badges), and a body that takes the remaining height. The
page never scrolls as a whole; long content scrolls inside a `Panel`.

| Component     | Role                                                                                                 |
| ------------- | ---------------------------------------------------------------------------------------------------- |
| `SitePage`    | Frame and header. Uses app navigation or document links, with optional guarded callbacks for Arcade. |
| `PageHeader`  | Shared navigation and badges inside the frame.                                                       |
| `SiteCard`    | A large pressable tile (Hub, Lab menu, Research Tools).                                              |
| `Panel`       | A bordered surface that scrolls its own content.                                                     |
| `OptionGroup` | One-of-many buttons: a toggle (`row`), a settings list (`rail`), or a `grid`.                        |
| `Dialog`      | A modal `<dialog>` controlled by `open`.                                                             |

Styles live in `siteComponents.css` (cards, panels, options), `pageHeader.css`
and `hub.css` (frame, Start, Hub). The Hub and Lab menus position their cards
with one `grid-template-areas`; the other pages use flex ratios.
