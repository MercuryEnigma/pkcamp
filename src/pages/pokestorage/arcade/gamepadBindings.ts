import type { GbaButton } from '../../../services/emulator/input'
import { GBA_BUTTONS } from './keyBindings'

type GamepadControl = `button:${number}` | `axis:${number}:${'-' | '+'}`
export type GamepadBindings = Readonly<
  Record<GbaButton, readonly GamepadControl[]>
>

const STANDARD_BINDINGS: GamepadBindings = {
  up: ['button:12', 'axis:1:-'],
  down: ['button:13', 'axis:1:+'],
  left: ['button:14', 'axis:0:-'],
  right: ['button:15', 'axis:0:+'],
  a: ['button:0'],
  b: ['button:1'],
  l: ['button:4'],
  r: ['button:5'],
  start: ['button:9'],
  select: ['button:8'],
}

const UNMAPPED_BINDINGS: GamepadBindings = {
  up: [],
  down: [],
  left: [],
  right: [],
  a: [],
  b: [],
  l: [],
  r: [],
  start: [],
  select: [],
}

export function defaultGamepadBindings(
  mapping: GamepadMappingType
): GamepadBindings {
  return mapping === 'standard' ? STANDARD_BINDINGS : UNMAPPED_BINDINGS
}

export function activeGamepadControls(
  pad: Gamepad
): ReadonlySet<GamepadControl> {
  const controls = new Set<GamepadControl>()
  pad.buttons.forEach((button, index) => {
    if (button.pressed || button.value >= 0.5) controls.add(`button:${index}`)
  })
  pad.axes.forEach((value, index) => {
    if (value <= -0.55) controls.add(`axis:${index}:-`)
    if (value >= 0.55) controls.add(`axis:${index}:+`)
  })
  return controls
}

export function mappedGamepadButtons(
  bindings: GamepadBindings,
  controls: ReadonlySet<GamepadControl>
): GbaButton[] {
  return GBA_BUTTONS.filter((button) =>
    bindings[button].some((control) => controls.has(control))
  )
}

export function assignGamepadControl(
  bindings: GamepadBindings,
  target: GbaButton,
  control: GamepadControl
): GamepadBindings {
  const next = { ...bindings }
  for (const button of GBA_BUTTONS) {
    next[button] =
      button === target
        ? [control]
        : bindings[button].filter((existing) => existing !== control)
  }
  return next
}

function storageKey(pad: Pick<Gamepad, 'id' | 'mapping'>): string {
  return `pkcamp:arcade:gamepad:${pad.mapping}:${pad.id}`
}

export function loadGamepadBindings(pad: Gamepad): GamepadBindings {
  const defaults = defaultGamepadBindings(pad.mapping)
  try {
    const raw = localStorage.getItem(storageKey(pad))
    if (!raw) return defaults
    const stored: unknown = JSON.parse(raw)
    if (!stored || typeof stored !== 'object') return defaults
    const bindings = { ...defaults }
    for (const button of GBA_BUTTONS) {
      const controls: unknown = (stored as Record<string, unknown>)[button]
      if (Array.isArray(controls) && controls.every(isGamepadControl)) {
        bindings[button] = controls
      }
    }
    return bindings
  } catch {
    return defaults
  }
}

function isGamepadControl(value: unknown): value is GamepadControl {
  return typeof value === 'string' && /^(button:\d+|axis:\d+:[+-])$/.test(value)
}

export function saveGamepadBindings(
  pad: Pick<Gamepad, 'id' | 'mapping'>,
  bindings: GamepadBindings
): void {
  try {
    localStorage.setItem(storageKey(pad), JSON.stringify(bindings))
  } catch {
    // The current controller keeps its bindings for this connection.
  }
}
