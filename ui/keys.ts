import { type Frame, type Key, matchesShortcut } from "tui"
import { COMMANDS, write } from "./commands.ts"
import { pathOf } from "./path.ts"
import { adjust, ask, type createState, FIELDS, open, reset, say } from "./state.ts"

type State = ReturnType<typeof createState>

// Columns and rows the window moves over the art for one press.
const PAN = { x: 4, y: 2 }

function focus(state: State, field: number) {
  state.focus = (field + FIELDS.length) % FIELDS.length
  return true
}

function pan(state: State, x: number, y: number, far: boolean) {
  const scale = far ? 5 : 1
  state.panX += x * PAN.x * scale
  state.panY += y * PAN.y * scale
  return true
}

/**
 * What a key does to the state. True when it did something.
 */
export function keys(state: State, key: Key, frame: Frame) {
  if (key.event === "release") return false
  state.message = ""
  if (state.asking) {
    const path = state.asking
    state.asking = ""
    if (key.text === "y") write(state, frame, path)
    return true
  }
  // A file dropped on the window arrives as its path, pasted.
  if (key.name === "paste") {
    const { error } = open(state, pathOf(key.text))
    if (error) say(state, error, frame.time, true)
    return true
  }
  if (matchesShortcut(key, "ctrl+k")) {
    ask(state, "commands", "")
    return true
  }

  const focused = FIELDS[state.focus].name
  switch (key.name) {
    case "left":
      return focus(state, state.focus - 1)
    case "right":
      return focus(state, state.focus + 1)
    case "tab":
      return focus(state, state.focus + (key.shift ? -1 : 1))
    case "up":
      adjust(state, focused, 1, key.shift ? 5 : 1)
      return true
    case "down":
      adjust(state, focused, -1, key.shift ? 5 : 1)
      return true
    case "backspace":
      reset(state, focused)
      return true
  }
  // A letter inside a paste is text, not a command.
  if (key.name !== "char" || !key.alone || key.ctrl || key.alt) return false
  if (key.text === "?") {
    ask(state, "commands", "")
    return true
  }

  // A terminal sends a capital as its own character, often without saying shift was down.
  const shifted = key.shift || key.text !== key.base
  switch (key.base) {
    case "h":
      return pan(state, -1, 0, shifted)
    case "l":
      return pan(state, 1, 0, shifted)
    case "k":
      return pan(state, 0, -1, shifted)
    case "j":
      return pan(state, 0, 1, shifted)
  }
  const command = COMMANDS.find((candidate) => candidate.key === key.base)
  if (!command) return false
  command.run(state, frame, shifted ? -1 : 1)
  return true
}
