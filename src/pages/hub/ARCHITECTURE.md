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
shared `PageHeader` (game, trainer, a diagonal divider, Back, the page name,
then the active zone, selected cartridge, Dropbox, language and GitHub), and a body that takes the remaining height. The
page never scrolls as a whole; long content scrolls inside a `Panel`.

| Component     | Role                                                                                                 |
| ------------- | ---------------------------------------------------------------------------------------------------- |
| `SitePage`    | Frame and header. Uses app navigation or document links, with optional guarded callbacks for Arcade. |
| `PageHeader`  | Shared navigation and badges inside the frame.                                                       |
| `SiteCard`    | A large pressable tile (the Arcade's adventure picker).                                              |
| `Panel`       | A bordered surface that scrolls its own content.                                                     |
| `OptionGroup` | One-of-many buttons: a toggle (`row`), a settings list (`rail`), or a `grid`.                        |
| `Dialog`      | A modal `<dialog>` controlled by `open`.                                                             |

Styles live in `siteComponents.css` (cards, panels, options), `pageHeader.css`
and `hub.css` (frame, Start, Hub). `bubbles.css` styles every bubble button:
the header badges, Camp's tools, Start's game bubbles and Continue button, and
the Hub's zone and Change game buttons. Those last rest light brown and, when
hovered, focused or open, wash lightly in their own color: a game in its
cartridge's, a zone in its zone's, the others in Camp's green. `wood.css` holds the board grain shared by Start's sign
and Camp's clipboard. Other pages use flex ratios.

## Hub

`WorldMap` pairs each zone tile with a button on the right rail. `HubArt`
draws the same subjects as the rail's `ZoneIcon` in flat theme colors with
rounded outlines like Start's cartridges. Camp is the main tile on the right,
with Change game below it. Lab and Arcade stack on the left. Portrait boards
set Camp above the other two.

Hovering or focusing either control highlights both. The rail handles keyboard
and screen-reader navigation, with each button described by its tile's status
line. The tiles are additional pointer targets. With no game, the Arcade is
disabled, and Camp waits while its adventure prepares.
