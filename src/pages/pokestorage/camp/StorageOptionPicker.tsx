import { useId, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useTranslation } from 'react-i18next'
import { foldStorageText } from './storageOrganize'

interface Option {
  id: string
  label: string
}

/** Keep the list in the modal's top layer, outside its scrolling form. */
export function StorageOptionPicker({
  label,
  placeholder,
  options,
  value = '',
  selected,
  disabled,
  inputMode,
  onInput,
  onSelect,
}: {
  label: string
  placeholder: string
  options: readonly Option[]
  value?: string
  selected?: readonly string[]
  disabled?: boolean
  inputMode?: 'numeric'
  onInput?: (value: string) => void
  onSelect: (id: string) => void
}) {
  const { t } = useTranslation('camp')
  const id = useId()
  const input = useRef<HTMLInputElement>(null)
  const popup = useRef<HTMLDivElement>(null)
  const [host, setHost] = useState<HTMLDialogElement | null>(null)
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(-1)
  const expanded = host !== null && !disabled
  const folded = useMemo(
    () => options.map((option) => foldStorageText(option.label)),
    [options]
  )
  const needle = foldStorageText(query)
  const visible = needle
    ? options.filter((_, index) => folded[index].includes(needle))
    : options
  const highlighted = expanded ? visible[active] : undefined

  useLayoutEffect(() => {
    if (!expanded || !host) return
    const field = input.current
    const dropdown = popup.current
    if (!field || !dropdown) return

    const body = field.closest('.camp-search-body')
    const viewport = window.visualViewport
    const position = () => {
      const anchor = field.getBoundingClientRect()
      const dialog = host.getBoundingClientRect()
      const scrollArea = body?.getBoundingClientRect()
      const top = Math.max(
        dialog.top,
        scrollArea?.top ?? 0,
        viewport?.offsetTop ?? 0
      )
      const bottom = Math.min(
        dialog.bottom,
        scrollArea?.bottom ?? Infinity,
        (viewport?.offsetTop ?? 0) + (viewport?.height ?? window.innerHeight)
      )
      const above = Math.max(0, anchor.top - top - 6)
      const below = Math.max(0, bottom - anchor.bottom - 6)
      const showAbove = below < 180 && above > below
      const space = showAbove ? above : below
      dropdown.style.visibility =
        space > 0 &&
        (!scrollArea ||
          (anchor.top >= scrollArea.top - 1 &&
            anchor.bottom <= scrollArea.bottom + 1))
          ? 'visible'
          : 'hidden'
      dropdown.style.left = `${anchor.left}px`
      dropdown.style.width = `${anchor.width}px`
      dropdown.style.maxHeight = `${Math.min(space, 240)}px`
      dropdown.style.top = `${showAbove ? anchor.top - 4 : anchor.bottom + 4}px`
      dropdown.style.transform = showAbove ? 'translateY(-100%)' : ''
    }

    position()
    host.addEventListener('scroll', position, true)
    window.addEventListener('resize', position)
    viewport?.addEventListener('resize', position)
    viewport?.addEventListener('scroll', position)
    return () => {
      host.removeEventListener('scroll', position, true)
      window.removeEventListener('resize', position)
      viewport?.removeEventListener('resize', position)
      viewport?.removeEventListener('scroll', position)
    }
  }, [expanded, host])

  useLayoutEffect(() => {
    const dropdown = popup.current
    const option = dropdown?.querySelector<HTMLElement>(
      '[data-highlighted=true]'
    )
    if (!dropdown || !option) return
    if (option.offsetTop < dropdown.scrollTop)
      dropdown.scrollTop = option.offsetTop
    else if (
      option.offsetTop + option.offsetHeight >
      dropdown.scrollTop + dropdown.clientHeight
    )
      dropdown.scrollTop =
        option.offsetTop + option.offsetHeight - dropdown.clientHeight
  }, [highlighted?.id])

  const open = (field: HTMLInputElement) => {
    setHost(field.closest('dialog'))
  }
  const close = () => {
    setHost(null)
    setQuery('')
    setActive(-1)
  }
  const choose = (option: Option) => {
    onSelect(option.id)
    close()
  }

  return (
    <div className="camp-option-field">
      <label htmlFor={id}>{label}</label>
      <input
        ref={input}
        id={id}
        type="text"
        inputMode={inputMode}
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={expanded}
        aria-controls={expanded ? `${id}-options` : undefined}
        aria-activedescendant={highlighted ? `${id}-${active}` : undefined}
        autoComplete="off"
        autoCapitalize="none"
        disabled={disabled}
        placeholder={value || placeholder}
        value={onInput || !expanded ? value : query}
        onFocus={(event) => open(event.currentTarget)}
        onClick={(event) => open(event.currentTarget)}
        onBlur={close}
        onChange={(event) => {
          setQuery(event.target.value)
          onInput?.(event.target.value)
          setActive(-1)
          open(event.currentTarget)
        }}
        onKeyDown={(event) => {
          if (event.nativeEvent.isComposing) return
          if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault()
            open(event.currentTarget)
            const next = event.key === 'ArrowDown' ? 1 : -1
            if (visible.length) {
              setActive((current) =>
                current < 0
                  ? next === 1
                    ? 0
                    : visible.length - 1
                  : (current + next + visible.length) % visible.length
              )
            }
          } else if (event.key === 'Enter' && expanded) {
            event.preventDefault()
            const option = highlighted ?? (needle ? visible[0] : undefined)
            if (option) choose(option)
          } else if (event.key === 'Escape' && expanded) {
            event.preventDefault()
            event.stopPropagation()
            close()
          }
        }}
      />
      {expanded &&
        host &&
        createPortal(
          <div ref={popup} className="camp-option-dropdown">
            <ul
              id={`${id}-options`}
              role="listbox"
              aria-label={label}
              aria-multiselectable={selected ? true : undefined}
            >
              {visible.map((option, index) => (
                <li
                  key={option.id}
                  id={`${id}-${index}`}
                  role="option"
                  aria-selected={
                    selected ? selected.includes(option.id) : active === index
                  }
                  data-highlighted={active === index || undefined}
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => choose(option)}
                >
                  <span>{option.label}</span>
                  {selected?.includes(option.id) && (
                    <span aria-hidden="true">✓</span>
                  )}
                </li>
              ))}
            </ul>
            {visible.length === 0 && (
              <p role="status">{t('StorageOrganize.noOptions')}</p>
            )}
          </div>,
          host
        )}
    </div>
  )
}
