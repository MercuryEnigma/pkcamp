import type { ReactNode } from 'react'

/** A link back to the screen this one belongs to. */
export type ScreenBack = { label: string; onClick: () => void }

/**
 * The top of every Lab screen: an optional back link, the screen title with an
 * optional caption, and an optional readout on the right. The children close
 * the header along its bottom rule: a progress meter or the screen's tabs.
 * Without them the header draws a plain rule.
 */
export function PcScreenHeader({
  title,
  back,
  caption,
  readout,
  children,
}: {
  title: ReactNode
  back?: ScreenBack
  caption?: ReactNode
  readout?: ReactNode
  children?: ReactNode
}) {
  return (
    <header className="pc-screen-header">
      <div className="pc-screen-header-row">
        {back && (
          <button type="button" className="pc-back" onClick={back.onClick}>
            {back.label}
          </button>
        )}
        <div className="pc-screen-heading">
          <h2 className="pc-screen-title">{title}</h2>
          {caption && <span className="pc-label">{caption}</span>}
        </div>
        {readout}
      </div>
      {children}
    </header>
  )
}
