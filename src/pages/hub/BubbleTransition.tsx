import { BubbleContext, type Transition } from './useBubbleTransition'
import { useRef, type ReactNode } from 'react'

// Keep the previous screen visible while React and the destination's services
// load. Only copy the presentation. Never keep a second editor or player alive.
export function BubbleTransition({ children }: { children: ReactNode }) {
  const pending = useRef<HTMLElement | null>(null)
  const startedAt = useRef(0)
  const transition: Transition = {
    begin(choice) {
      const page = choice.closest('main')
      if (!page) return
      choice.setAttribute('data-turning', '')
      const copy = page.cloneNode(true) as HTMLElement
      choice.removeAttribute('data-turning')
      copy.inert = true
      copy.setAttribute('aria-hidden', 'true')
      copy
        .querySelectorAll('dialog:not(:has([data-turning])), .bubble-merge')
        .forEach((node) => node.remove())
      // cloneNode doesn't copy scroll positions. Remember the view of a
      // long adventure list so the selected row stays under the pointer.
      let source = choice.parentElement
      let target =
        copy.querySelector<HTMLElement>('[data-turning]')?.parentElement
      while (source && target) {
        if (source.scrollTop)
          target.dataset.scrollTop = String(source.scrollTop)
        source = source.parentElement
        target = target.parentElement
      }
      startedAt.current = performance.now()
      pending.current = copy
    },
    onNavigate() {
      // A guard can veto a header or mode button. Capture it only after
      // navigation succeeds. The main menus pass their choice explicitly.
      const button = document.activeElement
      if (
        button?.matches(
          '.site-page-actions button.camp-dropbox-badge, .arcade-modes button'
        )
      ) {
        transition.begin(button)
      }
    },
    finish(page) {
      if (page !== null) pending.current = null
    },
    show(host) {
      if (!host || !pending.current) return
      // A lazy chunk and the service it uses can show successive fallbacks.
      // Continue the turn from the same point as the previous fallback.
      host.style.setProperty(
        '--turn-delay',
        startedAt.current - performance.now() + 'ms'
      )
      host.replaceChildren(pending.current)
      host
        .querySelectorAll<HTMLElement>('[data-scroll-top]')
        .forEach((panel) => {
          panel.scrollTop = Number(panel.dataset.scrollTop)
        })
    },
  }
  return (
    <BubbleContext.Provider value={transition}>
      {children}
    </BubbleContext.Provider>
  )
}
