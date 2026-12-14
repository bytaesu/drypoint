import { readFileSync, statSync } from "node:fs"
import { decodeJpeg } from "./jpeg.ts"
import { decodePng } from "./png.ts"

const PNG = [0x89, 0x50, 0x4e, 0x47]
const JPEG = [0xff, 0xd8, 0xff]
const MAX_ASPECT = 100

function startsWith(bytes: Uint8Array, magic: number[]) {
  return magic.every((byte, at) => bytes[at] === byte)
}

function read(path: string) {
  try {
    // A lone dash is the picture arriving on standard input.
    if (path === "-") return { bytes: readFileSync("/dev/stdin") }
    // A pipe or a device under a picture's name would be read without end.
    if (!statSync(path).isFile()) return { error: `${path} is not a regular file` }
    return { bytes: readFileSync(path) }
  } catch (error) {
    // The system's own words say why: missing, not permitted, a directory.
    return { error: (error as Error).message }
  }
}

/**
 * An image file's pixels as RGBA, by its first bytes: PNG or JPEG.
 */
export function decode(bytes: Uint8Array) {
  if (startsWith(bytes, PNG)) return decodePng(bytes)
  if (startsWith(bytes, JPEG)) return decodeJpeg(bytes)
  return { error: "not a PNG or JPEG" }
}

export function load(path: string) {
  const { bytes, error: unread } = read(path)
  if (!bytes) return { error: unread }
  const { bitmap, error } = decode(bytes)
  if (!bitmap) return { error: `${path}: ${error}` }
  // Rows grow with height over width, so a sliver would ask for rows without end.
  if (bitmap.height > bitmap.width * MAX_ASPECT)
    return { error: `${path}: too tall and thin to draw` }
  return { bitmap }
}
