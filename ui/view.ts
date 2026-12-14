import { basename } from "node:path"
import { type Frame, Input, setCell, text, widthOf } from "tui"
import { isColored } from "../convert/convert.ts"
import { matching, saveTo } from "./commands.ts"
import { pathOf } from "./path.ts"
import { ask, CHROME_ROWS, type createState, FIELDS, open, say, valueOf } from "./state.ts"
import { MARKS, STYLES } from "./theme.ts"

type State = ReturnType<typeof createState>

// Below this many columns the strip names a setting by its key alone.
const WIDE = 96
const HINTS = "←→ setting  ↑↓ adjust  y copy  e save  ? commands"
// A lit sphere the way a drypoint needle would cut it: one direction of stroke, closer together
// where the light falls.
const MARK = [
  "      /////// /",
  "   /////////// /",
  "  /////////// / / /",
  " ///////////// / /",
  "/////////// / / /   /",
  " /////// / / / /   /",
  "/ / / / / /   /   /",
  " / / / / /   /   /",
  "    /   /       /",
  "       /       /",
  "      /       /",
]
const MARK_COLUMNS = 21
const KEYS = [
  ["shift", "with a setting's letter, the other way"],
  ["← →  tab", "move along the settings"],
  ["↑ ↓", "adjust the one in focus; with shift, five steps"],
  ["backspace", "put it back to its default"],
  ["h j k l", "move over art larger than the window"],
]
const PROMPTS = [
  { prompt: "open", label: "Open", placeholder: "path to a picture" },
  { prompt: "save", label: "Save as", placeholder: "path for the art" },
  { prompt: "commands", label: "", placeholder: "type to find a command" },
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
  const { grid, panX, panY } = state
  const columns = Math.min(grid.columns, frame.rect.columns)
  const left = Math.floor((frame.rect.columns - columns) / 2)
  const top = Math.floor(Math.max(0, rows - grid.rows) / 2)
  for (let y = 0; y < Math.min(grid.rows, rows); y++) {
    for (let x = 0; x < columns; x++) {
      const cell = (y + panY) * grid.columns + x + panX
      setCell(frame.cells, left + x, top + y, grid.codes[cell], styleOf(state, frame, cell))
    }
  }
}

function drawCentered(frame: Frame, y: number, line: string, style: typeof STYLES.normal) {
  text(frame, Math.floor((frame.rect.columns - widthOf(line)) / 2), y, line, style)
}

function drawEmpty(frame: Frame, rows: number) {
  const marked = rows >= MARK.length + 6
  const top = Math.floor((rows - (marked ? MARK.length + 4 : 2)) / 2)
  const left = Math.floor((frame.rect.columns - MARK_COLUMNS) / 2)
  if (marked) {
    for (const [row, line] of MARK.entries()) text(frame, left, top + row, line, STYLES.normal)
  }
  const y = marked ? top + MARK.length + 1 : top
  drawCentered(frame, y, "drypoint", STYLES.strong)
  drawCentered(frame, y + 2, "Drop a picture here, or press o to type its path", STYLES.muted)
}

function drawCommands(state: State, frame: Frame, rows: number) {
  const found = matching(state.draft).slice(0, rows)
  for (const [row, { key, name }] of found.entries()) {
    const chosen = row === state.chosen
    text(frame, 1, row + 1, chosen ? MARKS.focus : " ", STYLES.strong)
    text(frame, 3, row + 1, key, STYLES.muted)
    text(frame, 7, row + 1, name, chosen ? STYLES.strong : STYLES.normal)
  }
  // The keys that are no command of their own, while nothing is being looked for.
  if (state.draft !== "") return
  for (const [row, [keys, does]] of KEYS.entries()) {
    const y = found.length + 2 + row
    if (y >= rows) return
    text(frame, 3, y, keys, STYLES.muted)
    text(frame, 16, y, does, STYLES.muted)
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
  const x = text(frame, mark + 1, y, `Replace ${state.asking}?`, STYLES.normal)
  text(frame, x + 2, y, "y replace  n keep", STYLES.muted)
}

function answer(state: State, frame: Frame, value: string) {
  const { prompt, chosen } = state
  ask(state, "", "")
  if (prompt === "commands") {
    matching(value)[chosen]?.run(state, frame, 1)
    return
  }
  if (value.trim() === "") return
  if (prompt === "save") return saveTo(state, frame, pathOf(value))
  const { error } = open(state, pathOf(value))
  if (error) say(state, error, frame.time, true)
}

// The one row that takes typing: a path to open, a path to save to, or a command's name.
function drawPrompt(state: State, frame: Frame, y: number) {
  const asked = PROMPTS.find(({ prompt }) => prompt === state.prompt)
  if (!asked) return
  const mark = text(frame, 1, y, MARKS.focus, STYLES.strong)
  const x = asked.label === "" ? mark + 1 : text(frame, mark + 1, y, asked.label, STYLES.normal) + 2
  Input.Root(
    frame,
    {
      id: "prompt",
      label: asked.label,
      value: state.draft,
      placeholder: asked.placeholder,
      onValueChange: (value, { reason }) => {
        state.draft = value
        state.chosen = 0
        // A picture dropped on the prompt needs no Enter after it.
        if (asked.prompt === "open" && reason === "paste") answer(state, frame, value)
      },
      onSubmit: (value) => answer(state, frame, value),
      onKey: (key) => {
        const last = matching(state.draft).length - 1
        switch (key.name) {
          case "escape":
            ask(state, "", "")
            return true
          case "up":
            state.chosen = Math.max(0, state.chosen - 1)
            return true
          case "down":
            state.chosen = Math.min(last, state.chosen + 1)
            return true
        }
        return false
      },
    },
    (root) =>
      Input.Field(root, {
        x,
        y,
        columns: frame.rect.columns - x - 1,
        rows: 1,
      }),
  )
}

function drawHints(state: State, frame: Frame, y: number) {
  const { columns } = frame.rect
  if (!state.source) return text(frame, 1, y, "o open  ? commands  q quit", STYLES.muted)
  const overflowing =
    state.grid.columns > columns || state.grid.rows > frame.rect.rows - CHROME_ROWS
  const end = text(frame, 1, y, overflowing ? `hjkl move  ${HINTS}` : HINTS, STYLES.muted)
  const about = `${basename(state.path)} ${MARKS.separator} ${state.grid.columns}×${state.grid.rows}`
  const x = columns - widthOf(about) - 1
  // A narrow window keeps the hints and lets the name go.
  if (x > end + 1) text(frame, x, y, about, STYLES.muted)
}

/**
 * Draws the whole screen from the state. Only what is typed into the prompt changes it.
 */
export function view(state: State, frame: Frame) {
  const { rows } = frame.rect
  const artRows = rows - CHROME_ROWS
  const listing = state.prompt === "commands"
  if (listing) drawCommands(state, frame, artRows)
  else if (state.source) drawArt(state, frame, artRows)
  else drawEmpty(frame, artRows)
  if (state.source && !listing) drawStrip(state, frame, rows - 2)

  if (state.asking) return drawQuestion(state, frame, rows - 1)
  if (state.prompt) return drawPrompt(state, frame, rows - 1)
  const showing = state.message !== "" && frame.time < state.messageUntil
  if (!showing) return drawHints(state, frame, rows - 1)
  drawMessage(state, frame, rows - 1)
  // Another frame while a message is up, so it clears itself when its time is over.
  if (state.messageUntil !== Infinity) frame.animate()
}
