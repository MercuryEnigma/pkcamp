import { useEffect, useRef, useState } from 'react'

export type DisplayMode = 'fullscreen' | 'tv' | null

interface WebKitFullscreenDocument extends Document {
  webkitFullscreenEnabled?: boolean
  webkitFullscreenElement?: Element | null
  webkitExitFullscreen?(): void
}

interface WebKitFullscreenElement extends HTMLDivElement {
  webkitRequestFullscreen?(): void
}

const fullscreenDocument = () => document as WebKitFullscreenDocument

function fullscreenElement(): Element | null {
  return (
    document.fullscreenElement ??
    fullscreenDocument().webkitFullscreenElement ??
    null
  )
}

function enterNativeFullscreen(element: WebKitFullscreenElement) {
  const doc = fullscreenDocument()
  try {
    if (doc.fullscreenEnabled && element.requestFullscreen) {
      void element.requestFullscreen().catch(() => {
        // Keep the viewport layout if element fullscreen is denied.
      })
    } else if (doc.webkitFullscreenEnabled && element.webkitRequestFullscreen) {
      element.webkitRequestFullscreen()
    }
  } catch {
    // The same viewport layout is available on iPhone and in restricted embeds.
  }
}

function exitNativeFullscreen() {
  if (document.fullscreenElement && document.exitFullscreen) {
    void document.exitFullscreen().catch(() => {})
  } else {
    fullscreenDocument().webkitExitFullscreen?.()
  }
}

export function useArcadeDisplay() {
  const displayRef = useRef<HTMLDivElement>(null)
  const modeRef = useRef<DisplayMode>(null)
  const hadDisplayMode = useRef(false)
  const [mode, setMode] = useState<DisplayMode>(null)
  const [mirroringPrompt, setMirroringPrompt] = useState(false)
  /** Whether the display holds the browser's own fullscreen. */
  const [native, setNative] = useState(false)

  const changeMode = (next: DisplayMode) => {
    const display = displayRef.current
    if (!display) return
    modeRef.current = next
    setMode(next)
    setMirroringPrompt(next === 'tv')
    if (next && fullscreenElement() !== display) enterNativeFullscreen(display)
    if (!next && fullscreenElement() === display) exitNativeFullscreen()
  }

  useEffect(() => {
    let wasNative = false
    const onFullscreenChange = () => {
      const display = displayRef.current
      setNative(Boolean(display) && fullscreenElement() === display)
      if (display && fullscreenElement() === display) {
        wasNative = true
        if (!modeRef.current) exitNativeFullscreen()
      } else if (wasNative) {
        wasNative = false
        // The system can leave fullscreen when opening Control Center.
        // TV Mode keeps its viewport layout and the same mirroring setup.
        if (modeRef.current === 'fullscreen') {
          modeRef.current = null
          setMode(null)
        }
      }
    }
    document.addEventListener('fullscreenchange', onFullscreenChange)
    document.addEventListener('webkitfullscreenchange', onFullscreenChange)
    return () => {
      document.removeEventListener('fullscreenchange', onFullscreenChange)
      document.removeEventListener('webkitfullscreenchange', onFullscreenChange)
    }
  }, [])

  useEffect(() => {
    if (mode || hadDisplayMode.current) {
      displayRef.current?.focus({ preventScroll: true })
    }
    hadDisplayMode.current = mode !== null
  }, [mode, mirroringPrompt])

  return {
    displayRef,
    mode,
    changeMode,
    mirroringPrompt,
    native,
    /**
     * Fullscreen needs a click or key press; a mode entered without one (a
     * controller connecting, a page opened in TV Mode) offers this instead.
     */
    canEnterFullscreen:
      fullscreenDocument().fullscreenEnabled === true ||
      fullscreenDocument().webkitFullscreenEnabled === true,
    enterFullscreen: () => {
      if (displayRef.current) enterNativeFullscreen(displayRef.current)
    },
    dismissPrompt: () => setMirroringPrompt(false),
    onEscape: () => {
      if (fullscreenElement() === displayRef.current) return
      if (mirroringPrompt) setMirroringPrompt(false)
      else changeMode(null)
    },
  }
}
