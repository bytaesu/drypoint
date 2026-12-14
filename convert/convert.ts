import { rampCode } from "./ramp.ts"
import { shrink } from "./shrink.ts"
import { GLYPHS, GRID_COLUMNS, GRID_ROWS, GRID_SIZE, matchGlyph } from "./shape.ts"
import { gammaOf, luminanceOf } from "./tone.ts"

export const MODES = ["ascii", "blocks"]
export const GLYPH_SETS = ["standard", "full"]

export const LIMITS = {
  width: { min: 8, max: 400 },
  tone: { min: -50, max: 50 },
  detail: { min: 0, max: 100 },
}

export const defaults = {
  mode: "ascii",
  width: 64,
  tone: 0,
  // How readily a cell is drawn by shape instead of by brightness: 0 never, 100 always.
  detail: 80,
  glyphs: "standard",
  color: false,
  invert: false,
}

const SPACE = 0x20
const UPPER_HALF = 0x2580
const LOWER_HALF = 0x2584
// A terminal cell is about twice as tall as it is wide.
const CELL_ASPECT = 2
// How far each region is pushed from the cell's brightest, so an edge inside the cell stands out.
const SHARPNESS = 2

/**
 * A decoded picture: 4 bytes a pixel, red, green, blue and alpha, row by row from the top left.
 */
export function prepare(bitmap: Parameters<typeof shrink>[0]) {
  const { width, height, pixels } = shrink(bitmap)
  // Where a picture is see-through the paper shows, and the paper is dark or light.
  return {
    width,
    height,
    pixels,
    onDark: luminanceOf(pixels, width * height, 0),
    onLight: luminanceOf(pixels, width * height, 255),
  }
}

/**
 * Blocks carry the picture in their colors, so they are colored whatever the setting says.
 */
export function isColored({ mode, color }: typeof defaults) {
  return color || mode === "blocks"
}

// Sums for half a cell: red, green and blue weighted by how solid each pixel is, then how solid
// the pixels are together, then how many there are.
const SUMS = 5

/**
 * The color of what there is to see in some halves of a cell, or -1 when no more than `least` of
 * their area is solid.
 */
function colorOf(sums: Float64Array, least: number, ...halves: number[]) {
  let red = 0
  let green = 0
  let blue = 0
  let solid = 0
  let count = 0
  for (const half of halves) {
    red += sums[half]
    green += sums[half + 1]
    blue += sums[half + 2]
    solid += sums[half + 3]
    count += sums[half + 4]
  }
  if (solid <= least * count) return -1
  return (
    (Math.round(red / solid) << 16) | (Math.round(green / solid) << 8) | Math.round(blue / solid)
  )
}

/**
 * The mean brightness of one rectangle of the picture, `across` by `down` from (`x`, `y`), with
 * its colors added to the sums at `at`.
 */
function gather(
  { width, height, pixels }: ReturnType<typeof prepare>,
  luminance: Float32Array,
  x: number,
  y: number,
  across: number,
  down: number,
  sums: Float64Array,
  at: number,
) {
  const left = Math.floor(x)
  const top = Math.floor(y)
  const right = Math.min(width, Math.max(left + 1, Math.floor(x + across)))
  const bottom = Math.min(height, Math.max(top + 1, Math.floor(y + down)))
  let light = 0
  for (let row = top; row < bottom; row++) {
    for (let column = left; column < right; column++) {
      const pixel = row * width + column
      light += luminance[pixel]
      const solid = pixels[pixel * 4 + 3] / 255
      sums[at] += pixels[pixel * 4] * solid
      sums[at + 1] += pixels[pixel * 4 + 1] * solid
      sums[at + 2] += pixels[pixel * 4 + 2] * solid
      sums[at + 3] += solid
      sums[at + 4]++
    }
  }
  return light / Math.max(1, (right - left) * (bottom - top))
}

/**
 * The picture as a grid of cells: a code point and two `0xrrggbb` colors each, -1 for none.
 */
export function convert(source: ReturnType<typeof prepare>, settings: typeof defaults) {
  const { width, height, onDark, onLight } = source
  const { mode, width: columns, tone, detail, glyphs, invert } = settings
  const rows = Math.max(1, Math.round((columns * height) / width / CELL_ASPECT))
  const codes = new Uint32Array(columns * rows)
  const foreground = new Int32Array(columns * rows)
  const background = new Int32Array(columns * rows).fill(-1)
  const set = glyphs === "full" ? GLYPHS.full : GLYPHS.standard
  const gamma = gammaOf(tone)
  const flat = 1 - detail / 100
  const stepX = width / columns / GRID_COLUMNS
  const stepY = height / rows / GRID_ROWS
  const vector = new Float32Array(GRID_SIZE)
  const luminance = invert ? onLight : onDark
  // The cell's upper half, then its lower half.
  const halves = new Float64Array(2 * SUMS)

  for (let cell = 0; cell < columns * rows; cell++) {
    const cellX = (cell % columns) * GRID_COLUMNS
    const cellY = Math.floor(cell / columns) * GRID_ROWS
    halves.fill(0)
    let mean = 0
    let brightest = 0
    let darkest = 1
    for (let region = 0; region < GRID_SIZE; region++) {
      const x0 = cellX + (region % GRID_COLUMNS)
      const y0 = cellY + Math.floor(region / GRID_COLUMNS)
      const half = region < GRID_SIZE / 2 ? 0 : SUMS
      const level = gather(source, luminance, x0 * stepX, y0 * stepY, stepX, stepY, halves, half)
      const value = (invert ? 1 - level : level) ** gamma
      vector[region] = value
      mean += value / GRID_SIZE
      brightest = Math.max(brightest, value)
      darkest = Math.min(darkest, value)
    }

    if (mode === "blocks") {
      // A half that is mostly see-through is left to the terminal's own background.
      const upper = colorOf(halves, 0.5, 0)
      const lower = colorOf(halves, 0.5, SUMS)
      if (upper < 0) {
        codes[cell] = lower < 0 ? SPACE : LOWER_HALF
        foreground[cell] = lower
        continue
      }
      codes[cell] = UPPER_HALF
      foreground[cell] = upper
      background[cell] = lower
      continue
    }
    foreground[cell] = colorOf(halves, 0, 0, SUMS)
    if (detail === 0 || brightest - darkest < flat) {
      codes[cell] = rampCode(mean)
      continue
    }
    for (let region = 0; region < GRID_SIZE && brightest > 0; region++) {
      vector[region] = (vector[region] / brightest) ** SHARPNESS * brightest
    }
    codes[cell] = matchGlyph(vector, set)
  }
  return { columns, rows, codes, foreground, background }
}
