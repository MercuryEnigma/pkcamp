const icons = {
  home: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
  grid: 'M5 2h14v20H5zM8 6h8v7H8zM9 17h.1M13 17h3',
  filters: 'M2 4h20l-8 9v6l-4 2v-8z',
  settings:
    'M4 6h4m4 0h8M4 12h10m4 0h2M4 18h2m4 0h10M8 4h4v4H8zM14 10h4v4h-4zM6 16h4v4H6z',
  view: 'M3 12a9 9 0 1 0 18 0a9 9 0 1 0-18 0M3 12h6m6 0h6M9 12a3 3 0 1 0 6 0a3 3 0 1 0-6 0',
  moveOne: 'M3 8h17m0 0-4-4m4 4-4 4M21 16H4m0 0 4-4m-4 4 4 4',
  groupMove:
    'M4 4h4v4H4zm6 0h4v4h-4zm6 0h4v4h-4zM4 10h4v4H4zm6 0h4v4h-4zm6 0h4v4h-4zM4 16h4v4H4zm6 0h4v4h-4zm6 0h4v4h-4z',
  trade: 'M4 10a8 8 0 0 1 14-3l2 3m0-6v6h-6M20 14a8 8 0 0 1-14 3l-2-3m0 6v-6h6',
  adventure: 'M2 5l7-3 6 3 7-3v17l-7 3-6-3-7 3zm7-3v17m6-14v17',
  play: 'M5 4a1.5 1.5 0 0 1 2.3-1.3l14 8a1.5 1.5 0 0 1 0 2.6l-14 8A1.5 1.5 0 0 1 5 20Z',
  // A television on its stand, two antennae up.
  tv: 'M3 8h18v11H3zM8 3l4 5 4-5M9 22h6',
  // A Game Boy Pocket (77.6 x 127.6 mm, 48 x 44 mm screen, a slightly rounder
  // bottom-right corner) sending its Pokémon on.
  transporter:
    'M3 2.15h10a1 1 0 0 1 1 1v16.9a1.8 1.8 0 0 1-1.8 1.8H3a1 1 0 0 1-1-1V3.15a1 1 0 0 1 1-1zM4.3 4.5h7.4v6.8H4.3zM17 12h5m-2.5-2.5L22 12l-2.5 2.5',
  // A link-cable plug: the GB-Link research tools.
  tools: 'M8 2v5m8-5v5M5 7h14v4a7 7 0 0 1-14 0zM12 18v4',
  news: 'M5 2h14v20H5zM8 7h8M8 11h8M8 15h5',
  sort: 'M7 3v18m-4-4 4 4 4-4M17 21V3m-4 4 4-4 4 4',
  search: 'M16 16l5 5M3 10a7 7 0 1 0 14 0a7 7 0 1 0-14 0',
}

export type Mode = keyof typeof icons

export function ModeIcon({ mode }: { mode: Mode }) {
  const solid = mode === 'groupMove' || mode === 'play'
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path
        d={icons[mode]}
        fill={solid ? 'currentColor' : 'none'}
        stroke={solid ? 'none' : 'currentColor'}
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}
