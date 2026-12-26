import { useTranslation } from 'react-i18next'
import { useEffect, useId, useRef, type ReactNode } from 'react'

/** A modal dialog controlled by `open`; Esc and the Close button call `onClose`. */
export function Dialog({
  title,
  open,
  onClose,
  children,
  actions,
  closeDisabled,
  inline = false,
  className = '',
}: {
  title: string
  open: boolean
  onClose: () => void
  children: ReactNode
  actions?: ReactNode
  closeDisabled?: boolean
  /** Render in the surrounding screen instead of the modal top layer. */
  inline?: boolean
  className?: string
}) {
  const { t } = useTranslation(['hub', 'common'] as const)

  const ref = useRef<HTMLDialogElement>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  const titleId = useId()
  useEffect(() => {
    const dialog = ref.current
    if (!dialog) return
    if (open) {
      if (!dialog.open) {
        if (inline) dialog.show()
        else dialog.showModal()
      }
      heading.current?.focus()
    }
    if (!open && dialog.open) dialog.close()
  }, [open, title, inline])
  return (
    <dialog
      ref={ref}
      className={`hub-dialog ${className}`}
      aria-labelledby={titleId}
      onKeyDown={(event) => {
        if (inline && event.key === 'Escape' && !event.defaultPrevented) {
          event.preventDefault()
          if (!closeDisabled) onClose()
        }
      }}
      onCancel={(event) => {
        event.preventDefault()
        if (!closeDisabled) onClose()
      }}
    >
      <h2 ref={heading} id={titleId} tabIndex={-1}>
        {title}
      </h2>
      {children}
      <div className="hub-dialog-actions">
        {actions ?? (
          <button type="button" disabled={closeDisabled} onClick={onClose}>
            {t('common:actions.close')}
          </button>
        )}
      </div>
    </dialog>
  )
}
