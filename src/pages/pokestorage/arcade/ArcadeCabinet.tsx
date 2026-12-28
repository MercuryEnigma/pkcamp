import type { ReactNode } from 'react'
import { coverStyle, useCover } from './skins/covers/cover'
import './arcadeCabinet.css'

/**
 * The Arcade's one cabinet: a lit marquee over a CRT whose glass wears the
 * chosen cover, with the coin door and its buttons beneath. The marquee
 * repeats the trainer and game the page header already names, so it is
 * decoration.
 */
export function ArcadeCabinet({
  marquee,
  children,
  start,
  end,
}: {
  marquee: string
  children: ReactNode
  /** Buttons at the base's left, like the Lab footer's (Controls, Skins). */
  start?: ReactNode
  /** Buttons at the base's right (Menu). */
  end?: ReactNode
}) {
  const cover = useCover()
  return (
    <div className="cab" style={coverStyle(cover)}>
      <div className="cab-marquee" aria-hidden="true">
        <span className="cab-marquee-title">{marquee}</span>
      </div>
      <div className="cab-screen">{children}</div>
      <div className="cab-deck">
        <div className="cab-deck-group">{start}</div>
        <div className="cab-coins" aria-hidden="true">
          <span className="cab-coin" />
          <span className="cab-coin" />
        </div>
        <div className="cab-deck-group">{end}</div>
      </div>
    </div>
  )
}
