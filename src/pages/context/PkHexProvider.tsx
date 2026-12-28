import { useSyncExternalStore, type ReactNode } from 'react'
import { pkhexRuntime } from '../../services/pkhex'
import { PkHexContext } from './PkHexContext'

export function PkHexProvider({ children }: { children: ReactNode }) {
  const value = useSyncExternalStore(
    pkhexRuntime.subscribe,
    pkhexRuntime.getSnapshot,
    pkhexRuntime.getSnapshot
  )

  return <PkHexContext.Provider value={value}>{children}</PkHexContext.Provider>
}
