// Two pixels across for each of the three regions of each of the most cells a picture may have:
// more than this is read on every change of a setting and seen in none of them.
const ENOUGH = 2400

/**
 * The picture at the size the conversion can use, each pixel the average of a square of the
 * original's. A see-through pixel adds nothing to the color of its square.
 */
export function shrink(bitmap: { width: number; height: number; pixels: Uint8Array }) {
  const { width, height, pixels } = bitmap
  const by = Math.ceil(width / ENOUGH)
  if (by === 1) return bitmap
  const columns = Math.floor(width / by)
  const rows = Math.max(1, Math.floor(height / by))
  const small = new Uint8Array(columns * rows * 4)
  for (let row = 0; row < rows; row++) {
    for (let column = 0; column < columns; column++) {
      let red = 0
      let green = 0
      let blue = 0
      let solid = 0
      for (let y = row * by; y < Math.min(height, (row + 1) * by); y++) {
        for (let x = column * by; x < (column + 1) * by; x++) {
          const at = (y * width + x) * 4
          const alpha = pixels[at + 3]
          red += pixels[at] * alpha
          green += pixels[at + 1] * alpha
          blue += pixels[at + 2] * alpha
          solid += alpha
        }
      }
      const to = (row * columns + column) * 4
      const weight = Math.max(1, solid)
      small[to] = red / weight
      small[to + 1] = green / weight
      small[to + 2] = blue / weight
      small[to + 3] = solid / (by * by)
    }
  }
  return { width: columns, height: rows, pixels: small }
}
