import { existsSync } from "node:fs"
import { convert, type defaults, invertFor, prepare } from "../convert/convert.ts"
import { load } from "../decode/decode.ts"
import { artOf, writeArt } from "../export/art.ts"

/**
 * Converts a picture without the interface: to a file, or to stdout.
 */
export function print(path: string, output: string, force: boolean, settings: typeof defaults) {
  const toFile = output !== "" && output !== "-"
  // Asked before the work, and never answered by replacing someone's file on a guess.
  if (toFile && !force && existsSync(output))
    return { error: `${output} is already there; pass --force to replace it` }
  const { bitmap, error } = load(path)
  if (!bitmap) return { error }
  const source = prepare(bitmap)
  // With no terminal to ask, the paper is dark unless told, or unless nothing would show on it.
  const shown = {
    ...settings,
    invert: settings.invert || invertFor(source, false),
  }
  const art = artOf(convert(source, shown), shown)
  if (toFile) return writeArt(output, art)
  process.stdout.write(`${art}\n`)
  return {}
}
