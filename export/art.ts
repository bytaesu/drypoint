import { randomUUID } from "node:crypto"
import { lstatSync, renameSync, rmSync, writeFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { type convert, type defaults, isColored } from "../convert/convert.ts"
import { toAnsi } from "./ansi.ts"
import { toText } from "./text.ts"

/**
 * The grid as it leaves the program: plain text, or with color escapes when it is colored.
 */
export function artOf(grid: ReturnType<typeof convert>, settings: typeof defaults) {
  return isColored(settings) ? toAnsi(grid) : toText(grid)
}

export function writeArt(path: string, art: string) {
  // Written beside the target and renamed over it, so a write that stops leaves no half file.
  const partial = join(dirname(path), `.drypoint-${randomUUID()}.tmp`)
  try {
    const existing = lstatSync(path, { throwIfNoEntry: false })
    // A rename would put a file where a link or a device was.
    if (existing && !existing.isFile()) return { error: `${path} is not a regular file` }
    writeFileSync(partial, `${art}\n`, {
      flag: "wx",
      mode: existing?.mode,
    })
    renameSync(partial, path)
  } catch (error) {
    rmSync(partial, { force: true })
    return { error: (error as Error).message.replaceAll(partial, () => path) }
  }
  return {}
}
