import { basename, extname } from "node:path"
import {
  convert,
  defaults,
  GLYPH_SETS,
  invertFor,
  LIMITS,
  MODES,
  prepare,
} from "../convert/convert.ts"
import { load } from "../decode/decode.ts"

/**
 * The settings in the order the strip shows them, each under the key that changes it.
 */
export const FIELDS = [
  { key: "m", name: "mode" },
  { key: "w", name: "width" },
  { key: "t", name: "tone" },
  { key: "d", name: "detail" },
  { key: "g", name: "glyphs" },
  { key: "c", name: "color" },
  { key: "i", name: "invert" },
] as const

// Rows the interface keeps for itself below the art: a blank one, the strip and the hints.
export const CHROME_ROWS = 3
const MESSAGE_MS = 2000

export function createState(settings: typeof defaults) {
  return {
    path: "",
    // No picture yet until one is opened.
    source: null as ReturnType<typeof prepare> | null,
    settings,
    grid: {
      columns: 0,
      rows: 0,
      codes: new Uint32Array(0),
      foreground: new Int32Array(0),
      background: new Int32Array(0),
    },
    // The width follows the window until it is set by hand.
    fitted: settings.width === defaults.width,
    focus: 1,
    // Whether the terminal's background is light, once it has said, and whether the user has
    // chosen the paper themselves: until then it follows the terminal and the picture.
    light: false,
    asked: false,
    decided: settings.invert,
    // How far the window has moved over art larger than itself.
    panX: 0,
    panY: 0,
    done: false,
    message: "",
    failed: false,
    messageUntil: 0,
    // What the bottom row asks for (a path to open, a path to save to, a command), what has
    // been typed there, and which of the commands that match it is picked.
    prompt: "",
    draft: "",
    chosen: 0,
    // The path a save is waiting on a yes for, and the paths this session has written.
    asking: "",
    saved: [] as string[],
  }
}

type State = ReturnType<typeof createState>

function clamp(value: number, { min, max }: { min: number; max: number }) {
  return Math.min(max, Math.max(min, value))
}

function cycle(choices: string[], current: string, direction: number) {
  return choices[(choices.indexOf(current) + direction + choices.length) % choices.length]
}

// Which paper the art is drawn for: what the user chose, or else what suits the terminal and
// the picture.
function paperOf(state: State) {
  if (state.decided || !state.source) return state.settings.invert
  return invertFor(state.source, state.light)
}

function apply(state: State, settings: typeof defaults) {
  state.settings = settings
  if (state.source) state.grid = convert(state.source, settings)
}

/**
 * Puts a picture on the screen, or says why it cannot be read.
 */
export function open(state: State, path: string) {
  const { bitmap, error } = load(path)
  if (!bitmap) return { error }
  state.path = path
  state.source = prepare(bitmap)
  state.panX = 0
  state.panY = 0
  apply(state, {
    ...state.settings,
    invert: paperOf(state),
  })
  return {}
}

/**
 * Takes the terminal's background, `#rrggbb`, the first time it is known.
 */
export function adapt(state: State, background: string | null) {
  if (state.asked || !background) return
  state.asked = true
  const red = Number.parseInt(background.slice(1, 3), 16)
  const green = Number.parseInt(background.slice(3, 5), 16)
  const blue = Number.parseInt(background.slice(5, 7), 16)
  state.light = 0.299 * red + 0.587 * green + 0.114 * blue > 127
  apply(state, {
    ...state.settings,
    invert: paperOf(state),
  })
}

export function ask(state: State, prompt: string, draft: string) {
  state.prompt = prompt
  state.draft = draft
  state.chosen = 0
}

/**
 * Every setting back to its default, the width back to following the window.
 */
export function resetAll(state: State) {
  state.fitted = true
  state.decided = false
  apply(state, {
    ...defaults,
    width: state.settings.width,
    invert: paperOf(state),
  })
}

/**
 * Moves one setting a step: `direction` is 1 or -1, and `scale` multiplies a number's step.
 */
export function adjust(
  state: State,
  name: (typeof FIELDS)[number]["name"],
  direction: number,
  scale = 1,
) {
  const { settings } = state
  const by = direction * scale
  switch (name) {
    case "mode":
      return apply(state, {
        ...settings,
        mode: cycle(MODES, settings.mode, direction),
      })
    case "glyphs":
      return apply(state, {
        ...settings,
        glyphs: cycle(GLYPH_SETS, settings.glyphs, direction),
      })
    case "color":
      return apply(state, {
        ...settings,
        color: !settings.color,
      })
    case "invert":
      state.decided = true
      return apply(state, {
        ...settings,
        invert: !settings.invert,
      })
    case "tone":
      return apply(state, {
        ...settings,
        tone: clamp(settings.tone + 2 * by, LIMITS.tone),
      })
    case "detail":
      return apply(state, {
        ...settings,
        detail: clamp(settings.detail + 5 * by, LIMITS.detail),
      })
    case "width":
      state.fitted = false
      return apply(state, {
        ...settings,
        width: clamp(settings.width + 2 * by, LIMITS.width),
      })
  }
}

export function reset(state: State, name: (typeof FIELDS)[number]["name"]) {
  const { settings } = state
  switch (name) {
    case "mode":
      return apply(state, {
        ...settings,
        mode: defaults.mode,
      })
    case "tone":
      return apply(state, {
        ...settings,
        tone: defaults.tone,
      })
    case "detail":
      return apply(state, {
        ...settings,
        detail: defaults.detail,
      })
    case "glyphs":
      return apply(state, {
        ...settings,
        glyphs: defaults.glyphs,
      })
    case "color":
      return apply(state, {
        ...settings,
        color: defaults.color,
      })
    case "invert":
      // Its default is whatever suits the terminal and the picture.
      state.decided = false
      return apply(state, {
        ...settings,
        invert: paperOf(state),
      })
    case "width":
      // A width has no default of its own: it goes back to following the window.
      state.fitted = true
  }
}

/**
 * The widest art that fits a window of this size, both ways, and the window kept over the art.
 */
export function fit(state: State, columns: number, rows: number) {
  if (!state.source) return
  const { width, height } = state.source
  const byHeight = Math.floor(((rows - CHROME_ROWS) * 2 * width) / height)
  const fitting = clamp(Math.min(columns - 2, byHeight), LIMITS.width)
  if (state.fitted && fitting !== state.settings.width) {
    apply(state, {
      ...state.settings,
      width: fitting,
    })
  }
  state.panX = clamp(state.panX, {
    min: 0,
    max: Math.max(0, state.grid.columns - columns),
  })
  state.panY = clamp(state.panY, {
    min: 0,
    max: Math.max(0, state.grid.rows - (rows - CHROME_ROWS)),
  })
}

export function valueOf(settings: typeof defaults, name: (typeof FIELDS)[number]["name"]) {
  switch (name) {
    case "mode":
      return settings.mode
    case "width":
      return String(settings.width)
    case "tone":
      return `${settings.tone > 0 ? "+" : ""}${settings.tone}`
    case "detail":
      return String(settings.detail)
    case "glyphs":
      return settings.glyphs
    case "color":
      return settings.color ? "on" : "off"
    case "invert":
      return settings.invert ? "on" : "off"
  }
}

export function say(state: State, message: string, now: number, failed = false) {
  state.message = message
  state.failed = failed
  // A failure stays until the next key; anything else clears itself.
  state.messageUntil = failed ? Infinity : now + MESSAGE_MS
}

/**
 * Where a save goes unless it is told otherwise: beside the shell, named after the picture.
 */
export function savePath(state: State, colored: boolean) {
  return `./${basename(state.path, extname(state.path))}.${colored ? "ansi" : "txt"}`
}
