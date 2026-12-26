import {
  createContext,
  useContext,
  useLayoutEffect,
  useRef,
  useCallback,
} from 'react'

type Bubble = { id: string; icon: Node }
export const HeaderBubbles = createContext<
  ((row: HTMLDivElement) => void) | null
>(null)

export function useHeaderBubbles() {
  // Arcade runs in its own document outside the app's navigation provider.
  const local = useBubbleHistory()
  const update = useContext(HeaderBubbles) ?? local
  const ref = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const row = ref.current
    if (row && !row.closest('[hidden]')) update(row)
  })
  return ref
}

const pop = [
  { transform: 'translateX(var(--stride)) scale(.18)', opacity: 0 },
  { transform: 'translateX(52%) scale(1.12,.74)', opacity: 1, offset: 0.32 },
  { transform: 'translateX(-9%) scale(.93,1.08)', offset: 0.65 },
  { transform: 'translateX(3%) scale(1.04,.97)', offset: 0.83 },
  { transform: 'none', opacity: 1 },
]

// Headers remount between routes. Keep only the previous variable icons, never
// their buttons, handlers or page state. A hidden Lab must not own the lineup.
export function useBubbleHistory() {
  const previous = useRef<Bubble[] | null>(null)
  return useCallback((row: HTMLDivElement) => {
    const buttons = Array.from(
      row.querySelectorAll<HTMLElement>(
        ':scope > .site-mode-button, :scope > .site-zone-button, :scope > .site-cartridge-button'
      )
    )
    const ids = buttons.map(
      (button) =>
        button.dataset.mode ??
        button.dataset.zone ??
        button.querySelector('svg')?.dataset.version ??
        'game'
    )
    const last = previous.current ?? (ids.includes('arcade') ? [] : null)
    if (
      last &&
      last.length === ids.length &&
      last.every((item, i) => item.id === ids[i])
    )
      return
    previous.current = buttons.map((button, i) => ({
      id: ids[i],
      icon: button.querySelector('svg')!.cloneNode(true),
    }))
    if (
      !last ||
      !row.animate ||
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    )
      return

    const badges = row.querySelectorAll<HTMLElement>(
      ':scope > .camp-dropbox-badge:not(.site-page-back)'
    )
    const anchor = badges[0]
    if (!anchor) return
    const stride =
      anchor.offsetWidth + parseFloat(getComputedStyle(row).columnGap)
    row.style.setProperty('--stride', stride + 'px')
    const added = buttons.filter(
      (_, i) => !last.some((item) => item.id === ids[i])
    )
    const removed = last.filter((item) => !ids.includes(item.id))
    const back = row.querySelector<HTMLElement>('.site-page-back')
    if (back && added.length !== removed.length) {
      back.animate(
        [
          { translate: (added.length - removed.length) * stride + 'px' },
          { translate: '0' },
        ],
        { duration: 320, easing: 'ease-out' }
      )
    }
    // Release from the nearest existing bubble, working right to left.
    added.reverse().forEach((button, i) => {
      button.animate(pop, {
        duration: 430,
        delay: (removed.length + i) * 190,
        fill: 'backwards',
      })
    })
    removed.forEach(({ icon }, i) => {
      const ghost = document.createElement('span')
      ghost.className = 'bubble-merge'
      ghost.setAttribute('aria-hidden', 'true')
      ghost.style.left =
        anchor.offsetLeft + (added.length - removed.length + i) * stride + 'px'
      ghost.append(icon)
      row.append(ghost)
      const motion = ghost.animate(pop, {
        duration: 320,
        direction: 'reverse',
        delay: i * 190,
      })
      motion.onfinish = motion.oncancel = () => ghost.remove()
    })
    if (added.length || removed.length) {
      const neighbor = badges[added.length]
      neighbor?.animate(
        [
          { scale: '1' },
          { scale: '1.12 .9' },
          { scale: '.95 1.08' },
          { scale: '1' },
        ],
        { duration: 310, delay: removed.length ? removed.length * 190 : 0 }
      )
    }
  }, [])
}
