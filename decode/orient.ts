const EXIF = [0x45, 0x78, 0x69, 0x66, 0, 0]
const APP1 = 0xe1
const START_OF_SCAN = 0xda
const ORIENTATION = 0x0112

function fromTiff(view: DataView, start: number, end: number) {
  if (start + 8 > end) return 1
  const little = view.getUint16(start) === 0x4949
  const directory = start + view.getUint32(start + 4, little)
  if (directory + 2 > end) return 1
  const entries = view.getUint16(directory, little)
  for (let entry = directory + 2; entry < directory + 2 + entries * 12; entry += 12) {
    if (entry + 12 > end) return 1
    if (view.getUint16(entry, little) !== ORIENTATION) continue
    const value = view.getUint16(entry + 8, little)
    return value >= 1 && value <= 8 ? value : 1
  }
  return 1
}

/**
 * How a JPEG says it should be turned, by its Exif tag: 1 to 8, and 1 when it does not say.
 */
export function orientationOf(bytes: Uint8Array) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  // After the two-byte start: FF, a marker, then a length that counts its own two bytes.
  for (let at = 2; at + 4 <= bytes.length && bytes[at] === 0xff;) {
    const marker = bytes[at + 1]
    const next = at + 2 + view.getUint16(at + 2)
    if (marker === START_OF_SCAN) return 1
    if (marker === APP1 && EXIF.every((byte, index) => bytes[at + 4 + index] === byte))
      return fromTiff(view, at + 10, Math.min(next, bytes.length))
    at = next
  }
  return 1
}

// The pixel of the stored picture that lands at (x, y) of the upright one.
function storedAt(orientation: number, x: number, y: number, width: number, height: number) {
  switch (orientation) {
    case 2:
      return y * width + (width - 1 - x)
    case 3:
      return (height - 1 - y) * width + (width - 1 - x)
    case 4:
      return (height - 1 - y) * width + x
    case 5:
      return x * width + y
    case 6:
      return (height - 1 - x) * width + y
    case 7:
      return (height - 1 - x) * width + (width - 1 - y)
    case 8:
      return x * width + (width - 1 - y)
    default:
      return y * width + x
  }
}

/**
 * The picture turned upright. A camera stores what its sensor saw and notes which way it was held.
 */
export function upright(
  {
    width,
    height,
    pixels,
  }: {
    width: number
    height: number
    pixels: Uint8Array
  },
  orientation: number,
) {
  if (orientation === 1) return { width, height, pixels }
  const turned = orientation >= 5
  const columns = turned ? height : width
  const rows = turned ? width : height
  const output = new Uint8Array(pixels.length)
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < columns; x++) {
      const from = storedAt(orientation, x, y, width, height) * 4
      output.set(pixels.subarray(from, from + 4), (y * columns + x) * 4)
    }
  }
  return { width: columns, height: rows, pixels: output }
}
