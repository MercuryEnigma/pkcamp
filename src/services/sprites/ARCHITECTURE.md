# Sprite architecture

Normalized Pokémon requests resolve to a verified asset path or an explicit
fallback. Generated manifests describe PokeAPI, Shuffle, PokémonDB, and PMD
SpriteCollab coverage; resolution does not parse saves or perform I/O.
`catalog.ts` owns selectable sources and page consumers import it directly.

`resources.ts` caches one resolver per source and owns the `sprites` service
(subscribe / getSnapshot / select), mirroring the guide service. The shared `useSpriteStartup`
hook selects the saved source when settings load or change. A six-request
queue preloads up to 30 base sprites at low priority. Other images load on
demand. Switching sources replaces queued work while active requests finish.
Views read the resolver with `useSprites` or `useSpriteResolver`.

The whole site uses `COEP: credentialless` so it can display public images
from other hosts without sending credentials.

```mermaid
flowchart TB
  Generated["generated*.ts"] --> Sources["sources / pokemonDbSource / pmdCollabSource"]
  Sources --> Catalog["catalog.ts<br/>SPRITE_SOURCES · DEFAULT_SPRITE_SOURCE_ID"]
  Sources --> Pure["resolver.ts<br/>resolveSpriteFromManifest · initializeSpriteResolver"]
  Catalog & Pure --> Resources["resources.ts<br/>spriteSource · spriteResolver · sprites.select"]
  Resources --> Queue["SpritePreloader<br/>preload · drain → browser Image"]
  Settings["useStorageSettings"] --> Startup["useSpriteStartup"]
  Startup --> Resources
  Resources --> Views["useSprites · useSpriteResolver"]
```
