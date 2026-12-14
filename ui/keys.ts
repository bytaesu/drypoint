import { existsSync } from "node:fs"
import type { Frame, Key } from "tui"
import { isColored } from "../convert/convert.ts"
import { toAnsi } from "../export/ansi.ts"
import { artOf, writeArt } from "../export/art.ts"
import { toText } from "../export/text.ts"
import { adjust, type createState, FIELDS, reset, savePath, say } from "./state.ts"

type State = ReturnType<typeof createState>

function copy(state: State, frame: Frame) {
  const { grid, settings } = state
  // Color codes paste as noise, so only blocks, which are nothing without them, keep theirs.
  frame.copy(settings.mode === "blocks" ? toAnsi(grid) : toText(grid))
  say(state, `Copied  ${grid.columns}×${grid.rows}`, frame.time)
}

function write(state: State, frame: Frame, path: string) {
  const { error } = writeArt(path, artOf(state.grid, state.settings))
  if (error) return say(state, error, frame.time, true)
  if (!state.saved.includes(path)) state.saved.push(path)
  say(state, `Saved  ./${path}`, frame.time)
}

function save(state: State, frame: Frame) {
  const path = savePath(state, isColored(state.settings))
  // A file this session wrote is its own to replace; any other one is asked about first.
  if (existsSync(path) && !state.saved.includes(path)) {
    state.asking = path
    return
  }
  write(state, frame, path)
}

function focus(state: State, field: number) {
  state.focus = (field + FIELDS.length) % FIELDS.length
  return true
}

/**
 * What a key does to the state. True when it did something.
 */
export function keys(state: State, key: Key, frame: Frame) {
  if (key.event === "release") return false
  if (state.help) {
    state.help = false
    return true
  }
  state.message = ""
  if (state.asking) {
    const path = state.asking
    state.asking = ""
    if (key.text === "y") write(state, frame, path)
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
  if (key.name !== "char" || !key.alone) return false

  const field = FIELDS.findIndex((candidate) => candidate.key === key.base)
  if (field >= 0) {
    // A terminal sends a capital as its own character, often without saying shift was down.
    adjust(state, FIELDS[field].name, key.shift || key.text !== key.base ? -1 : 1)
    return focus(state, field)
  }
  switch (key.text) {
    case "f":
      state.fitted = true
      return true
    case "y":
      copy(state, frame)
      return true
    case "e":
      save(state, frame)
      return true
    case "?":
      state.help = true
      return true
    case "q":
      state.done = true
      return true
  }
  return false
}
