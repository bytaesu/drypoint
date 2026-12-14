import jpeg from "jpeg-js"
import { orientationOf, upright } from "./orient.ts"

function read(bytes: Uint8Array) {
  try {
    return jpeg.decode(bytes, { useTArray: true })
  } catch {
    return null
  }
}

/**
 * A JPEG's pixels as RGBA, the way up its camera noted.
 */
export function decodeJpeg(bytes: Uint8Array) {
  const decoded = read(bytes)
  if (!decoded) return { error: "JPEG data is damaged or of a kind this cannot read" }
  const bitmap = upright(
    {
      width: decoded.width,
      height: decoded.height,
      pixels: decoded.data,
    },
    orientationOf(bytes),
  )
  return { bitmap }
}
