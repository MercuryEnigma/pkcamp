import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
} from 'react'

/**
 * The Lab's sub-menu bar: tabs that switch a screen between its views. The
 * tabs share the strip's width and scroll sideways when they do not fit; the
 * strip fades at an edge with more tabs beyond it.
 * Arrow keys, Home and End move between tabs; Enter or Space opens one, so
 * moving through them never leaves a view with unsaved changes. Give the
 * controlled panel `pcTabPanel(panelId, value)`.
 */
export function PcTabs<T extends string>({
  label,
  options,
  value,
  onChange,
  panelId,
  disabled,
}: {
  label: string
  options: readonly (readonly [T, string])[]
  value: T
  onChange: (value: T) => void
  panelId: string
  disabled?: boolean
}) {
  const strip = useRef<HTMLDivElement>(null)
  const [more, setMore] = useState<'start' | 'end' | 'both' | null>(null)
  const measure = useCallback(() => {
    const list = strip.current
    if (!list) return
    const before = list.scrollLeft > 1
    const after = list.scrollLeft < list.scrollWidth - list.clientWidth - 1
    setMore(before && after ? 'both' : before ? 'start' : after ? 'end' : null)
  }, [])
  useEffect(() => {
    const list = strip.current
    if (!list || typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(measure)
    observer.observe(list)
    return () => observer.disconnect()
  }, [measure])

  // Centre the open tab when the strip scrolls, clear of the edge fades.
  useLayoutEffect(() => {
    const list = strip.current
    const tab = list?.querySelector<HTMLElement>('[aria-selected="true"]')
    if (!list || !tab) return
    list.scrollLeft = tab.offsetLeft - (list.clientWidth - tab.offsetWidth) / 2
    measure()
  }, [value, measure])

  const move = (event: KeyboardEvent<HTMLButtonElement>) => {
    const tabs = [
      ...(strip.current?.querySelectorAll<HTMLButtonElement>(
        '[role="tab"]:enabled'
      ) ?? []),
    ]
    const at = tabs.indexOf(event.currentTarget)
    const targets: Record<string, number> = {
      ArrowLeft: at - 1,
      ArrowRight: at + 1,
      Home: 0,
      End: tabs.length - 1,
    }
    const next = targets[event.key]
    if (next === undefined || !tabs.length) return
    event.preventDefault()
    tabs[(next + tabs.length) % tabs.length].focus()
  }

  return (
    <div
      ref={strip}
      className="pc-tabs"
      role="tablist"
      aria-label={label}
      data-more={more ?? undefined}
      onScroll={measure}
    >
      {options.map(([option, text]) => (
        <button
          key={option}
          type="button"
          role="tab"
          id={`${panelId}-tab-${option}`}
          aria-selected={option === value}
          aria-controls={panelId}
          tabIndex={option === value ? 0 : -1}
          disabled={disabled}
          onKeyDown={move}
          onClick={() => {
            if (option !== value) onChange(option)
          }}
        >
          {text}
        </button>
      ))}
    </div>
  )
}
