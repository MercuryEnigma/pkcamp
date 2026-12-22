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
  className = '',
}: {
  title: string
  open: boolean
  onClose: () => void
  children: ReactNode
  actions?: ReactNode
  closeDisabled?: boolean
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
      if (!dialog.open) dialog.showModal()
      heading.current?.focus()
    }
    if (!open && dialog.open) dialog.close()
  }, [open, title])
  return (
    <dialog
      ref={ref}
      className={`hub-dialog ${className}`}
      aria-labelledby={titleId}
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
