import { useSyncExternalStore, type CSSProperties } from 'react'
import aqua from './aqua.svg?url'
import crimson from './crimson.svg?url'
import electric from './electric.svg?url'
import emerald from './emerald.svg?url'
import fairy from './fairy.svg?url'
import pine from './pine.svg?url'
import ruby from './ruby.svg?url'
import sapphire from './sapphire.svg?url'
import './cover.css'

export const covers = [
  'ruby',
  'sapphire',
  'emerald',
  'fairy',
  'crimson',
  'pine',
  'aqua',
  'electric',
] as const
export type Cover = (typeof covers)[number]
const key = 'pkcamp:arcade:cover'
const listeners = new Set<() => void>()

function read(): Cover | null {
  try {
    const saved = localStorage.getItem(key)
    return covers.find((id) => id === saved) ?? null
  } catch {
    return null
  }
}

/**
 * Until the player picks one, each game wears its own cover. Every Arcade
 * page names its game in `?game=`.
 */
const gameCovers: Readonly<Record<string, Cover>> = {
  ruby: 'ruby',
  sapphire: 'sapphire',
  emerald: 'emerald',
  firered: 'crimson',
  leafgreen: 'pine',
}
function gameCover(): Cover {
  const game = new URLSearchParams(window.location.search).get('game')
  return (game && gameCovers[game]) || 'ruby'
}

let current = read()
function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export function useCover(): Cover {
  return useSyncExternalStore(subscribe, () => current) ?? gameCover()
}

export function selectCover(cover: Cover) {
  current = cover
  try {
    localStorage.setItem(key, cover)
  } catch {
    // Storage may be unavailable. Keep the selection for this session.
  }
  listeners.forEach((listener) => listener())
}

const art: Readonly<Record<Cover, string>> = {
  ruby,
  sapphire,
  emerald,
  fairy,
  crimson,
  pine,
  aqua,
  electric,
}

/**
 * The cover's art as `--cover-art`. A url() inside a custom property resolves
 * against the page rather than the stylesheet, so the bundled URL is set here.
 */
export function coverStyle(cover: Cover): CSSProperties {
  return { '--cover-art': `url("${art[cover]}")` } as CSSProperties
}
