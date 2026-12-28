import { enableIsolation } from './services/emulator/enableIsolation'
import React from 'react'
import ReactDOM from 'react-dom/client'
import { BubbleTransition } from './pages/hub/BubbleTransition'
import App from './App.tsx'
import './index.css'
// Storage and the rest of the app still work when workers are unavailable.
async function boot() {
  const ready = await enableIsolation().catch(() => true)
  if (!ready) return
  ReactDOM.createRoot(document.getElementById('root')!).render(
    <React.StrictMode>
      <BubbleTransition>
        <App />
      </BubbleTransition>
    </React.StrictMode>
  )
}
void boot()
