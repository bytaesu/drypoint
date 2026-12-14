import { COVERAGE } from "./coverage.ts"

// Shape matching after Alex Harri's "ASCII rendering" and vercel-labs/arcade: a cell becomes
// the character whose ink sits where the cell's light does.
export const GRID_COLUMNS = 3
export const GRID_ROWS = 6
export const GRID_SIZE = GRID_COLUMNS * GRID_ROWS

// Letters and digits read as text rather than texture, so the standard set leaves them out.
const STANDARD = " .,'`\":;!|-_=~^+*/\\<>()[]{}?#%&@$"

// No glyph fills a region completely, so each region is scaled by the most ink any glyph puts
// there; a fully lit cell then lands on the densest glyph instead of falling short of all of them.
const measured = Object.entries(COVERAGE)
const peak = measured[0][1].map((_, at) => Math.max(...measured.map(([, vector]) => vector[at])))

const full = measured.map(([character, vector]) => ({
  code: character.charCodeAt(0),
  vector: vector.map((value, at) => value / peak[at]),
}))

export const GLYPHS = {
  standard: full.filter((glyph) => STANDARD.includes(String.fromCharCode(glyph.code))),
  full,
}

/**
 * The code point of the glyph nearest to a cell's light, one value per grid region.
 */
export function matchGlyph(vector: Float32Array, glyphs: typeof full) {
  let code = 32
  let nearest = Infinity
  for (const glyph of glyphs) {
    let distance = 0
    for (let at = 0; at < GRID_SIZE && distance < nearest; at++) {
      const difference = vector[at] - glyph.vector[at]
      distance += difference * difference
    }
    if (distance >= nearest) continue
    nearest = distance
    code = glyph.code
  }
  return code
}
