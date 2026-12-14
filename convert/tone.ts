// How little of the way from the paper to its opposite still counts as nothing to see.
const LOST = 0.1

function percentile(histogram: Uint32Array, count: number) {
  let seen = 0
  for (let level = 0; level < 256; level++) {
    seen += histogram[level]
    if (seen >= count) return level
  }
  return 255
}

/**
 * Each pixel's brightness from 0 to 1 as it looks over paper of a given gray, stretched between
 * the 1st and 99th percentile so a dull photo still uses the whole range.
 */
export function luminanceOf(pixels: Uint8Array, count: number, paper: number) {
  const luminance = new Float32Array(count)
  const histogram = new Uint32Array(256)
  let visible = 0
  for (let pixel = 0; pixel < count; pixel++) {
    const at = pixel * 4
    const alpha = pixels[at + 3] / 255
    const level = 0.299 * pixels[at] + 0.587 * pixels[at + 1] + 0.114 * pixels[at + 2]
    luminance[pixel] = level * alpha + paper * (1 - alpha)
    // What cannot be seen says nothing about how dull the picture is.
    if (alpha === 0) continue
    histogram[Math.round(luminance[pixel])]++
    visible++
  }
  // Where paper shows through, the range reaches to it: a logo of one color still stands out.
  const bare = visible < count
  const low = Math.min(percentile(histogram, visible * 0.01), bare ? paper : 255)
  const high = Math.max(percentile(histogram, visible * 0.99), bare ? paper : 0)
  // A picture of one brightness has no range to stretch, so it keeps the brightness it has.
  const from = high > low ? low : 0
  const range = high > low ? high - low : 255
  for (let pixel = 0; pixel < count; pixel++) {
    luminance[pixel] = Math.min(1, Math.max(0, (luminance[pixel] - from) / range))
  }
  return luminance
}

/**
 * Whether a picture with see-through parts has nothing in it that stands out from the paper:
 * a black logo on a dark terminal, a white one on a light one.
 */
export function isLost(pixels: Uint8Array, luminance: Float32Array, paper: number) {
  let apart = 0
  let visible = 0
  for (let pixel = 0; pixel < luminance.length; pixel++) {
    if (pixels[pixel * 4 + 3] === 0) continue
    apart += Math.abs(luminance[pixel] - paper / 255)
    visible++
  }
  return visible > 0 && visible < luminance.length && apart / visible < LOST
}

/**
 * The exponent for a tone setting: 0 leaves brightness alone, +25 halves it, -25 doubles it.
 */
export function gammaOf(tone: number) {
  return 2 ** (-tone / 25)
}
