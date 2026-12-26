import {
  useId,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type ReactNode,
} from 'react'

/**
 * Opens a top-layer menu below a header button or left of the Camp tools.
 */
export function PopoverMenu({
  label,
  className,
  placement = 'below',
  focus = '[role^="menuitem"]',
  button,
  children,
}: {
  /** Accessible name of the button and its menu. */
  label: string
  className?: string
  placement?: 'below' | 'left'
  /** Selects the item to focus when the menu opens. */
  focus?: string
  button: ReactNode
  /** Menu items; choosing one closes the menu and refocuses the button. */
  children: ReactNode
}) {
  const menuId = useId()
  const menu = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const [open, setOpen] = useState(false)
  const [position, setPosition] = useState<CSSProperties>({})
  const moveFocus = (event: KeyboardEvent) => {
    const items = Array.from(menu.current!.querySelectorAll('button'))
    const current = items.indexOf(document.activeElement as HTMLButtonElement)
    const index =
      event.key === 'Home'
        ? 0
        : event.key === 'End'
          ? items.length - 1
          : event.key === 'ArrowDown'
            ? (current + 1) % items.length
            : event.key === 'ArrowUp'
              ? (current - 1 + items.length) % items.length
              : null
    if (index !== null) {
      event.preventDefault()
      items[index]?.focus()
    }
    if (event.key === 'Tab') menu.current?.hidePopover()
  }

  return (
    <>
      <button
        ref={trigger}
        type="button"
        className={className}
        aria-label={label}
        title={label}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={menuId}
        popoverTarget={menuId}
        onClick={() => {
          const rect = trigger.current!.getBoundingClientRect()
          const { innerWidth, innerHeight } = window
          if (placement === 'left') {
            setPosition({
              right: innerWidth - rect.left + 6,
              bottom: Math.min(innerHeight - rect.bottom, innerHeight * 0.35),
              maxWidth: rect.left - 12,
              boxSizing: 'border-box',
            })
            return
          }
          setPosition({
            top: rect.bottom + 6,
            ...(rect.left + rect.width / 2 < innerWidth / 2
              ? { left: rect.left }
              : { right: innerWidth - rect.right }),
          })
        }}
        onKeyDown={(event) => {
          if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault()
            trigger.current?.click()
          }
        }}
      >
        {button}
      </button>
      <div
        ref={menu}
        id={menuId}
        popover="auto"
        role="menu"
        aria-label={label}
        className="camp-popover-menu"
        style={position}
        onToggle={(event) => {
          const expanded = event.newState === 'open'
          setOpen(expanded)
          if (expanded)
            menu.current?.querySelector<HTMLButtonElement>(focus)?.focus()
        }}
        onKeyDown={moveFocus}
        onClick={(event) => {
          if ((event.target as Element).closest('[role^="menuitem"]')) {
            menu.current?.hidePopover()
            trigger.current?.focus()
          }
        }}
      >
        {children}
      </div>
    </>
  )
}
