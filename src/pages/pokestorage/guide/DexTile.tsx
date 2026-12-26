import type { ReactNode } from 'react'
import { spriteDisplayImageSrc, type SpriteDisplay } from '../spriteDisplay'
import './dexGrid.css'

/** The Lab adds registration marks, while the Arcade shows the ROM index. */
export function DexTile({
  dex,
  name,
  display,
  selected,
  status,
  onSelect,
  children,
}: {
  dex: number | null
  name: string
  display: SpriteDisplay
  selected: boolean
  status?: string
  onSelect: () => void
  children?: ReactNode
}) {
  return (
    <li>
      <button
        type="button"
        className="pc-cell"
        data-status={status}
        aria-pressed={selected}
        onClick={onSelect}
      >
        {dex !== null && (
          <span className="pc-cell-number">
            #{String(dex).padStart(3, '0')}
          </span>
        )}
        <img src={spriteDisplayImageSrc(display)} alt="" loading="lazy" />
        <span className="pc-cell-name">{name}</span>
        {children}
      </button>
    </li>
  )
}
