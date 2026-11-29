import { useCallback, useEffect, useRef, useState, type RefObject } from 'react'
import type {
  GbaButton,
  GbaInputTracker,
} from '../../../services/emulator/input'
import {
  activeGamepadControls,
  assignGamepadControl,
  defaultGamepadBindings,
  loadGamepadBindings,
  mappedGamepadButtons,
  saveGamepadBindings,
  type GamepadBindings,
} from './gamepadBindings'

const SOURCE = 'gamepad'
const NO_BUTTONS: readonly GbaButton[] = []
const NO_CONTROLS: ReturnType<typeof activeGamepadControls> = new Set()

function readGamepads(): (Gamepad | null)[] | null {
  try {
    return navigator.getGamepads?.() ?? null
  } catch {
    return null
  }
}

export function hasConnectedGamepad(): boolean {
  return readGamepads()?.some((pad) => pad?.connected) ?? false
}

interface Controller {
  id: string
  index: number
  mapping: GamepadMappingType
  bindings: GamepadBindings
}

export function useArcadeGamepad(
  inputRef: RefObject<GbaInputTracker | null>,
  pausedRef: RefObject<boolean>,
  previewOpen: boolean
) {
  const [available, setAvailable] = useState(
    () => typeof navigator.getGamepads === 'function'
  )
  const [controller, setController] = useState<Controller | null>(null)
  const [lastName, setLastName] = useState<string | null>(null)
  const [preview, setPreview] = useState<readonly GbaButton[]>(NO_BUTTONS)
  const [capturing, setCapturing] = useState<GbaButton | null>(null)
  const controllerRef = useRef<Controller | null>(null)
  const previewOpenRef = useRef(previewOpen)
  const capturingRef = useRef<GbaButton | null>(null)
  const previousControls = useRef(NO_CONTROLS)
  const needsNeutral = useRef(true)

  const suspend = useCallback(() => {
    needsNeutral.current = true
    inputRef.current?.releaseSource(SOURCE)
  }, [inputRef])

  const capture = useCallback((button: GbaButton | null) => {
    capturingRef.current = button
    setCapturing(button)
  }, [])

  useEffect(() => {
    previewOpenRef.current = previewOpen
  }, [previewOpen])

  const updateBindings = useCallback(
    (next: GamepadBindings) => {
      const current = controllerRef.current
      if (!current) return
      const updated = { ...current, bindings: next }
      controllerRef.current = updated
      setController(updated)
      saveGamepadBindings(current, next)
      suspend()
      capture(null)
    },
    [capture, suspend]
  )

  useEffect(() => {
    if (!available) return
    let frame = 0
    let focused = document.hasFocus()
    let tracker: GbaInputTracker | null = null
    let lastPreview = NO_BUTTONS
    let lastSent = NO_BUTTONS
    const release = () => {
      suspend()
      lastSent = NO_BUTTONS
    }
    const blur = () => {
      focused = false
      release()
      capture(null)
    }
    const focus = () => {
      focused = true
    }
    const visibility = () => {
      release()
      if (document.hidden) capture(null)
    }
    const selectController = (pad: Gamepad | null) => {
      release()
      capture(null)
      previousControls.current = NO_CONTROLS
      const next = pad
        ? {
            id: pad.id,
            index: pad.index,
            mapping: pad.mapping,
            bindings: loadGamepadBindings(pad),
          }
        : null
      controllerRef.current = next
      setController(next)
      if (next) setLastName(next.id)
      return next
    }
    const disconnect = (event: GamepadEvent) => {
      if (event.gamepad.index === controllerRef.current?.index)
        selectController(null)
    }
    const poll = () => {
      const pads = readGamepads()
      if (!pads) {
        selectController(null)
        setPreview(NO_BUTTONS)
        setAvailable(false)
        return
      }
      let current = controllerRef.current
      const selected = current ? pads[current.index] : null
      const stillConnected =
        current &&
        selected?.connected &&
        selected.id === current.id &&
        selected.mapping === current.mapping
      const pad = stillConnected
        ? selected
        : (pads.find((candidate) => candidate?.connected) ?? null)
      if (!stillConnected && (current || pad)) current = selectController(pad)

      const active = focused && !document.hidden
      const controls = pad && active ? activeGamepadControls(pad) : NO_CONTROLS
      const target = capturingRef.current
      if (current && active && previewOpenRef.current && target) {
        const nextControl = [...controls].find(
          (control) => !previousControls.current.has(control)
        )
        if (nextControl) {
          updateBindings(
            assignGamepadControl(current.bindings, target, nextControl)
          )
          current = controllerRef.current
        }
      }
      previousControls.current = controls

      const buttons =
        current && pad && active
          ? mappedGamepadButtons(current.bindings, controls)
          : NO_BUTTONS
      const nextPreview = previewOpenRef.current ? buttons : NO_BUTTONS
      if (!sameButtons(lastPreview, nextPreview)) {
        lastPreview = nextPreview
        setPreview(nextPreview)
      }

      if (tracker !== inputRef.current) {
        tracker = inputRef.current
        release()
      }
      if (!tracker || pausedRef.current || !current || !pad || !active) {
        if (!needsNeutral.current || lastSent.length) release()
      } else if (needsNeutral.current) {
        if (buttons.length === 0) needsNeutral.current = false
        lastSent = NO_BUTTONS
      } else if (!sameButtons(lastSent, buttons)) {
        tracker.setSource(SOURCE, buttons)
        lastSent = buttons
      }
      frame = requestAnimationFrame(poll)
    }

    window.addEventListener('blur', blur)
    window.addEventListener('focus', focus)
    window.addEventListener('gamepaddisconnected', disconnect)
    document.addEventListener('visibilitychange', visibility)
    frame = requestAnimationFrame(poll)
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('blur', blur)
      window.removeEventListener('focus', focus)
      window.removeEventListener('gamepaddisconnected', disconnect)
      document.removeEventListener('visibilitychange', visibility)
      suspend()
    }
  }, [available, capture, inputRef, pausedRef, suspend, updateBindings])

  return {
    available,
    controller,
    lastName,
    preview,
    capturing,
    capture,
    suspend,
    restoreDefaults: () => {
      if (controller) updateBindings(defaultGamepadBindings(controller.mapping))
    },
  }
}

function sameButtons(
  left: readonly GbaButton[],
  right: readonly GbaButton[]
): boolean {
  return (
    left.length === right.length &&
    left.every((button, index) => button === right[index])
  )
}
