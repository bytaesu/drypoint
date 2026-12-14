import { type Frame, setCell, text, widthOf } from "tui"
import { basename } from "node:path"
import { isColored } from "../convert/convert.ts"
import { CHROME_ROWS, type createState, FIELDS, valueOf } from "./state.ts"
import { MARKS, STYLES } from "./theme.ts"

type State = ReturnType<typeof createState>

// Below this many columns the strip names a setting by its key alone.
const WIDE = 96
const HINTS = "←→ setting  ↑↓ adjust  y copy  e save  ? help"
const HELP = [
  ["m w t d g c i", "change that setting; with shift, the other way"],
  ["← →  tab", "move along the settings"],
  ["↑ ↓", "adjust the one in focus; with shift, five steps"],
  ["backspace", "put it back to its default"],
  ["f", "fit the width to the window"],
  ["y", "copy the art"],
  ["e", "save it beside the shell"],
  ["q", "quit"],
]

// 32 levels a channel, so a long session of new colors cannot grow the style table without end.
function coarse(color: number) {
  return color & 0xf8f8f8
}

function styleOf({ grid, settings }: State, frame: Frame, cell: number) {
  const fg = grid.foreground[cell]
  const bg = grid.background[cell]
  if (!isColored(settings) || fg < 0) return 0
  if (bg < 0) return frame.styles.colors(coarse(fg), -1)
  return frame.styles.rgb(fg, bg)
}

function drawArt(state: State, frame: Frame, rows: number) {
  const { grid } = state
  const columns = Math.min(grid.columns, frame.rect.columns)
  const left = Math.floor((frame.rect.columns - columns) / 2)
  const top = Math.floor(Math.max(0, rows - grid.rows) / 2)
  for (let y = 0; y < Math.min(grid.rows, rows); y++) {
    for (let x = 0; x < columns; x++) {
      const cell = y * grid.columns + x
      setCell(frame.cells, left + x, top + y, grid.codes[cell], styleOf(state, frame, cell))
    }
  }
}

function drawHelp(frame: Frame) {
  for (const [row, [keys, does]] of HELP.entries()) {
    text(frame, 2, row + 1, keys, STYLES.normal)
    text(frame, 18, row + 1, does, STYLES.muted)
  }
}

function drawStrip(state: State, frame: Frame, y: number) {
  const wide = frame.rect.columns >= WIDE
  let x = 0
  for (const [index, { key, name }] of FIELDS.entries()) {
    const focused = index === state.focus
    x = text(frame, x, y, focused ? `${MARKS.focus} ` : "  ", STYLES.strong)
    x = text(frame, x, y, `${wide ? name : key} `, STYLES.muted)
    x = text(frame, x, y, valueOf(state.settings, name), focused ? STYLES.focus : STYLES.normal) + 1
  }
}

function drawMessage(state: State, frame: Frame, y: number) {
  const x = text(
    frame,
    1,
    y,
    state.failed ? MARKS.failed : MARKS.ok,
    state.failed ? STYLES.failed : STYLES.ok,
  )
  text(frame, x + 1, y, state.message, STYLES.normal)
}

function drawQuestion(state: State, frame: Frame, y: number) {
  const mark = text(frame, 1, y, MARKS.ask, STYLES.strong)
  const x = text(frame, mark + 1, y, `Replace ./${state.asking}?`, STYLES.normal)
  text(frame, x + 2, y, "y replace  n keep", STYLES.muted)
}

/**
 * Draws the whole screen from the state, and changes nothing.
 */
export function view(state: State, frame: Frame) {
  const { columns, rows } = frame.rect
  const artRows = rows - CHROME_ROWS
  if (state.help) drawHelp(frame)
  else drawArt(state, frame, artRows)
  drawStrip(state, frame, rows - 2)

  if (state.asking) return drawQuestion(state, frame, rows - 1)
  const showing = state.message !== "" && frame.time < state.messageUntil
  if (showing) drawMessage(state, frame, rows - 1)
  else text(frame, 1, rows - 1, HINTS, STYLES.muted)
  // Another frame while a message is up, so it clears itself when its time is over.
  if (showing && state.messageUntil !== Infinity) frame.animate()

  const about = `${basename(state.path)} ${MARKS.separator} ${state.grid.columns}×${state.grid.rows}`
  text(frame, columns - widthOf(about) - 1, rows - 1, about, STYLES.muted)
}
