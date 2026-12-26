import { HeaderBubbles, useBubbleHistory } from './pages/hub/useHeaderBubbles'
import { NavigationProvider } from './pages/context/NavigationProvider'
import { Campsite } from './pages/Campsite'
import { PkHexProvider } from './pages/context/PkHexProvider'

function App() {
  const bubbles = useBubbleHistory()
  return (
    <PkHexProvider>
      <NavigationProvider>
        <HeaderBubbles.Provider value={bubbles}>
          <Campsite />
        </HeaderBubbles.Provider>
      </NavigationProvider>
    </PkHexProvider>
  )
}

export default App
