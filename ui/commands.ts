import { existsSync } from "node:fs"
import type { Frame } from "tui"
import { isColored } from "../convert/convert.ts"
import { toAnsi } from "../export/ansi.ts"
import { artOf, writeArt } from "../export/art.ts"
import { toText } from "../export/text.ts"
import { adjust, ask, type createState, FIELDS, resetAll, savePath, say } from "./state.ts"

type State = ReturnType<typeof createState>

function copy(state: State, frame: Frame) {
  if (!state.source) return
  const { grid, settings } = state
  // Color codes paste as noise, so only blocks, which are nothing without them, keep theirs.
  frame.copy(settings.mode === "blocks" ? toAnsi(grid) : toText(grid))
  say(state, `Copied  ${grid.columns}×${grid.rows}`, frame.time)
}

export function write(state: State, frame: Frame, path: string) {
  const { error } = writeArt(path, artOf(state.grid, state.settings))
  if (error) return say(state, error, frame.time, true)
  if (!state.saved.includes(path)) state.saved.push(path)
  say(state, `Saved  ${path}`, frame.time)
}

export function saveTo(state: State, frame: Frame, path: string) {
  // A file this session wrote is its own to replace; any other one is asked about first.
  if (existsSync(path) && !state.saved.includes(path)) {
    state.asking = path
    return
  }
  write(state, frame, path)
}

/**
 * Everything the screen can be told to do, under the key that does it. `direction` is -1 when
 * the key came with shift.
 */
export const COMMANDS = [
  {
    key: "o",
    name: "Open a picture",
    run: (state: State, _frame: Frame, _direction: number) => ask(state, "open", ""),
  },
  {
    key: "y",
    name: "Copy the art",
    run: (state: State, frame: Frame, _direction: number) => copy(state, frame),
  },
  {
    key: "e",
    name: "Save the art",
    run: (state: State, _frame: Frame, _direction: number) => {
      if (state.source) ask(state, "save", savePath(state, isColored(state.settings)))
    },
  },
  ...FIELDS.map(({ key, name }, index) => ({
    key,
    name: `Change ${name}`,
    run: (state: State, _frame: Frame, direction: number) => {
      state.focus = index
      adjust(state, name, direction)
    },
  })),
  {
    key: "f",
    name: "Fit the width to the window",
    run: (state: State, _frame: Frame, _direction: number) => {
      state.fitted = true
    },
  },
  {
    key: "r",
    name: "Reset every setting",
    run: (state: State, _frame: Frame, _direction: number) => resetAll(state),
  },
  {
    key: "q",
    name: "Quit",
    run: (state: State, _frame: Frame, _direction: number) => {
      state.done = true
    },
  },
]

/**
 * The commands whose name holds what was typed, whatever its case.
 */
export function matching(query: string) {
  const wanted = query.trim().toLowerCase()
  return COMMANDS.filter(({ name }) => name.toLowerCase().includes(wanted))
}
