import { useEffect } from 'react'
import { pkhexRuntime } from './services/pkhex'
import { prepareMgba } from './services/emulator/mgbaRuntime'
import { HeaderBubbles, useBubbleHistory } from './pages/hub/useHeaderBubbles'
import { NavigationProvider } from './pages/context/NavigationProvider'
import { Campsite } from './pages/Campsite'
import { PkHexProvider } from './pages/context/PkHexProvider'

function Site({ started }: { started: boolean }) {
  const bubbles = useBubbleHistory()
  useEffect(() => {
    // These runtimes are independent of storage and each other. Errors
    // surface only at a destination that actually needs the runtime.
    void pkhexRuntime.ensure().catch(() => {})
    void prepareMgba().catch(() => {})
  }, [])
  return (
    <PkHexProvider>
      <NavigationProvider>
        <HeaderBubbles.Provider value={bubbles}>
          <Campsite started={started} />
        </HeaderBubbles.Provider>
      </NavigationProvider>
    </PkHexProvider>
  )
}

export default Site
