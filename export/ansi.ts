import type { convert } from "../convert/convert.ts"

// 38 sets the text color and 48 the one behind it; one more than either gives it back to the
// terminal.
function sgr(code: number, color: number) {
  if (color < 0) return `\x1b[${code + 1}m`
  return `\x1b[${code};2;${color >> 16};${(color >> 8) & 0xff};${color & 0xff}m`
}

/**
 * The grid as text with 24-bit color escapes, a color written only where it changes.
 */
export function toAnsi({
  columns,
  rows,
  codes,
  foreground,
  background,
}: ReturnType<typeof convert>) {
  const lines: string[] = []
  for (let y = 0; y < rows; y++) {
    let line = ""
    let fg = -1
    let bg = -1
    for (let cell = y * columns; cell < (y + 1) * columns; cell++) {
      if (foreground[cell] !== fg) {
        fg = foreground[cell]
        line += sgr(38, fg)
      }
      if (background[cell] !== bg) {
        bg = background[cell]
        line += sgr(48, bg)
      }
      line += String.fromCodePoint(codes[cell])
    }
    lines.push(`${line}\x1b[0m`)
  }
  return lines.join("\n")
}
