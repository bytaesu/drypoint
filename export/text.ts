import type { convert } from "../convert/convert.ts"

/**
 * The grid as plain text, one line a row, without trailing spaces.
 */
export function toText({ columns, rows, codes }: ReturnType<typeof convert>) {
  const lines: string[] = []
  for (let y = 0; y < rows; y++) {
    lines.push(String.fromCodePoint(...codes.subarray(y * columns, (y + 1) * columns)).trimEnd())
  }
  return lines.join("\n")
}
