import { createContext, useContext } from 'react'

export type Transition = {
  begin: (choice: Element) => void
  onNavigate: () => void
  finish: (page?: HTMLElement | null) => void
  show: (host: HTMLDivElement | null) => void
}
export const BubbleContext = createContext<Transition | null>(null)

export function useBubbleTransition() {
  return useContext(BubbleContext)
}
