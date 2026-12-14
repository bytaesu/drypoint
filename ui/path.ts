import { homedir } from "node:os"
import { join } from "node:path"

/**
 * A path as it was typed, pasted or dropped. A terminal hands over a dropped file's name the way
 * a shell would want it: in quotes, or with a backslash before each space.
 */
export function pathOf(text: string) {
  const trimmed = text.trim()
  const quoted =
    trimmed.length > 1 && (trimmed[0] === "'" || trimmed[0] === '"') && trimmed.endsWith(trimmed[0])
  const bare = quoted ? trimmed.slice(1, -1) : trimmed.replace(/\\(.)/g, "$1")
  if (bare.startsWith("~/")) return join(homedir(), bare.slice(2))
  return bare
}
