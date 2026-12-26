import { useEffect, useId, useRef, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import './arcadeMenu.css'

/** The ✕ at the top right of every page on the cabinet's screen. */
export function CabinetCloseButton({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation('common')
  return (
    <button
      type="button"
      className="arcade-menu-close"
      aria-label={t('actions.close')}
      title={t('actions.close')}
      onClick={onClose}
    >
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M6 6l12 12M18 6 6 18" />
      </svg>
    </button>
  )
}

type CabinetPageProps = {
  title: string
  onClose: () => void
  children: ReactNode
}

/**
 * A page the cabinet's base opens over the screen, outside play (the
 * adventure picker). It is an inline dialog, as the pause menu is, so it
 * stays on the glass; Escape and its ✕ close it.
 */
export function CabinetPage({ title, onClose, children }: CabinetPageProps) {
  const ref = useRef<HTMLDialogElement>(null)
  const titleId = useId()
  useEffect(() => {
    const page = ref.current
    if (!page || page.open) return
    page.show()
    page.scrollTop = 0
    page.querySelector<HTMLElement>('.arcade-menu-close')?.focus()
  }, [])
  return (
    <dialog
      ref={ref}
      className="arcade-menu"
      aria-labelledby={titleId}
      onClose={onClose}
      onKeyDown={(event) => {
        if (event.key !== 'Escape') return
        event.preventDefault()
        ref.current?.close()
      }}
    >
      <div className="arcade-menu-view">
        <header className="arcade-menu-header">
          <h2 id={titleId}>{title}</h2>
          <CabinetCloseButton onClose={() => ref.current?.close()} />
        </header>
        <div className="arcade-menu-body">{children}</div>
      </div>
    </dialog>
  )
}
