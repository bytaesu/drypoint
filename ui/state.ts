import { basename, extname } from "node:path"
import { convert, defaults, GLYPH_SETS, LIMITS, MODES, type prepare } from "../convert/convert.ts"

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

export function createState(
  path: string,
  source: ReturnType<typeof prepare>,
  settings: typeof defaults,
) {
  return {
    path,
    source,
    settings,
    grid: convert(source, settings),
    // The width follows the window until it is set by hand.
    fitted: settings.width === defaults.width,
    focus: 1,
    help: false,
    done: false,
    message: "",
    failed: false,
    messageUntil: 0,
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

function apply(state: State, settings: typeof defaults) {
  state.settings = settings
  state.grid = convert(state.source, settings)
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
      return apply(state, {
        ...settings,
        invert: defaults.invert,
      })
    case "width":
      // A width has no default of its own: it goes back to following the window.
      state.fitted = true
  }
}

/**
 * The widest art that fits a window of this size, both ways.
 */
export function fit(state: State, columns: number, rows: number) {
  if (!state.fitted) return
  const { width, height } = state.source
  const byHeight = Math.floor(((rows - CHROME_ROWS) * 2 * width) / height)
  const fitting = clamp(Math.min(columns - 2, byHeight), LIMITS.width)
  if (fitting === state.settings.width) return
  apply(state, {
    ...state.settings,
    width: fitting,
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
 * Where a save goes: beside the shell, named after the picture.
 */
export function savePath(state: State, colored: boolean) {
  return `${basename(state.path, extname(state.path))}.${colored ? "ansi" : "txt"}`
}
