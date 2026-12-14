import { crc32, inflateSync } from "node:zlib"

const SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]
// Signature, then IHDR: a length, a type, 13 bytes and a checksum.
const HEADER_END = 33
// Samples per pixel by PNG color type: 0 gray, 2 RGB, 3 palette, 4 gray + alpha, 6 RGBA.
const SAMPLES = [1, 0, 3, 1, 2, 0, 4]
// The bit depths each color type may have.
const DEPTHS = [[1, 2, 4, 8, 16], [], [8, 16], [1, 2, 4, 8], [8, 16], [], [8, 16]]
const PALETTE = 3
// A few bytes can claim any size, so the claim is checked before memory is asked for.
const MAX_PIXELS = 100_000_000
// Where each pass of an interlaced picture starts, and its step: left, top, across, down.
const ADAM7 = [
  [0, 0, 8, 8],
  [4, 0, 8, 8],
  [0, 4, 4, 8],
  [2, 0, 4, 4],
  [0, 2, 2, 4],
  [1, 0, 2, 2],
  [0, 1, 1, 2],
]
const WHOLE = [[0, 0, 1, 1]]
const DAMAGED = "PNG data is damaged"

function headerOf(bytes: Uint8Array, view: DataView) {
  if (bytes.length < HEADER_END || SIGNATURE.some((byte, at) => bytes[at] !== byte)) return null
  if (view.getUint32(8) !== 13 || typeOf(bytes, 8) !== "IHDR") return null
  const width = view.getUint32(16)
  const height = view.getUint32(20)
  const depth = bytes[24]
  const colorType = bytes[25]
  if (width === 0 || height === 0 || !DEPTHS[colorType]?.includes(depth)) return null
  // Compression and filter have one method each; interlace has none or Adam7.
  if (bytes[26] !== 0 || bytes[27] !== 0 || bytes[28] > 1) return null
  return { width, height, depth, colorType, interlaced: bytes[28] === 1 }
}

function typeOf(bytes: Uint8Array, at: number) {
  return String.fromCharCode(bytes[at + 4], bytes[at + 5], bytes[at + 6], bytes[at + 7])
}

function chunksOf(bytes: Uint8Array, view: DataView) {
  const data: Uint8Array[] = []
  let palette = bytes.subarray(0, 0)
  let transparency = bytes.subarray(0, 0)
  for (let at = SIGNATURE.length; at + 12 <= bytes.length;) {
    const length = view.getUint32(at)
    const end = at + 8 + length
    if (end + 4 > bytes.length) return null
    if (crc32(bytes.subarray(at + 4, end)) !== view.getUint32(end)) return null
    const chunk = bytes.subarray(at + 8, end)
    const type = typeOf(bytes, at)
    at = end + 4
    switch (type) {
      case "IHDR":
        continue
      case "PLTE":
        palette = chunk
        continue
      case "tRNS":
        transparency = chunk
        continue
      case "IDAT":
        data.push(chunk)
        continue
      case "IEND":
        return { data, palette, transparency }
    }
    // A capital first letter marks a chunk the picture cannot be read without.
    if ((type.charCodeAt(0) & 0x20) === 0) return null
  }
  return { data, palette, transparency }
}

function join(chunks: Uint8Array[]) {
  const joined = new Uint8Array(chunks.reduce((total, chunk) => total + chunk.length, 0))
  let filled = 0
  for (const chunk of chunks) {
    joined.set(chunk, filled)
    filled += chunk.length
  }
  return joined
}

function inflate(compressed: Uint8Array, maxOutputLength: number) {
  try {
    // No more than the picture needs, however far the data would unfold.
    return inflateSync(compressed, { maxOutputLength })
  } catch {
    return null
  }
}

function paeth(left: number, up: number, corner: number) {
  const estimate = left + up - corner
  const fromLeft = Math.abs(estimate - left)
  const fromUp = Math.abs(estimate - up)
  const fromCorner = Math.abs(estimate - corner)
  if (fromLeft <= fromUp && fromLeft <= fromCorner) return left
  return fromUp <= fromCorner ? up : corner
}

function predict(filter: number, left: number, up: number, corner: number) {
  switch (filter) {
    case 1:
      return left
    case 2:
      return up
    case 3:
      return (left + up) >> 1
    case 4:
      return paeth(left, up, corner)
    default:
      return 0
  }
}

function unfilter(raw: Uint8Array, from: number, rows: number, rowBytes: number, reach: number) {
  const lines = new Uint8Array(rows * rowBytes)
  for (let y = 0; y < rows; y++) {
    const start = from + y * (rowBytes + 1)
    if (raw[start] > 4) return null
    for (let x = 0; x < rowBytes; x++) {
      const at = y * rowBytes + x
      const left = x >= reach ? lines[at - reach] : 0
      const up = y > 0 ? lines[at - rowBytes] : 0
      const corner = x >= reach && y > 0 ? lines[at - rowBytes - reach] : 0
      lines[at] = raw[start + 1 + x] + predict(raw[start], left, up, corner)
    }
  }
  return lines
}

function sampleAt(lines: Uint8Array, start: number, index: number, depth: number) {
  if (depth === 16) return (lines[start + index * 2] << 8) | lines[start + index * 2 + 1]
  if (depth === 8) return lines[start + index]
  const bit = index * depth
  return (lines[start + (bit >> 3)] >> (8 - depth - (bit & 7))) & ((1 << depth) - 1)
}

/**
 * A PNG's pixels as RGBA.
 */
export function decodePng(bytes: Uint8Array) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const header = headerOf(bytes, view)
  if (!header) return { error: DAMAGED }
  const { width, height, depth, colorType, interlaced } = header
  if (width * height > MAX_PIXELS) return { error: "PNG is too large" }
  const chunks = chunksOf(bytes, view)
  if (!chunks) return { error: DAMAGED }
  const { palette, transparency } = chunks
  const indexed = colorType === PALETTE
  if (indexed && (palette.length === 0 || palette.length % 3 !== 0)) return { error: DAMAGED }

  const samples = SAMPLES[colorType]
  const passes = (interlaced ? ADAM7 : WHOLE)
    .map(([left, top, across, down]) => ({
      left,
      top,
      across,
      down,
      columns: Math.ceil((width - left) / across),
      rows: Math.ceil((height - top) / down),
    }))
    .filter(({ columns, rows }) => columns > 0 && rows > 0)
  const rowBytesOf = (columns: number) => Math.ceil((columns * samples * depth) / 8)
  const expected = passes.reduce(
    (total, { columns, rows }) => total + rows * (rowBytesOf(columns) + 1),
    0,
  )
  const raw = inflate(join(chunks.data), expected)
  if (!raw || raw.length < expected) return { error: DAMAGED }

  const gray = samples < 3
  const mask = (1 << depth) - 1
  // To 8 bits: the high byte of 16, and fewer bits spread over the whole range.
  const shift = depth === 16 ? 8 : 0
  const scale = depth < 8 ? 255 / mask : 1
  // Without an alpha sample, one color named in tRNS can stand for see-through.
  const keyed = !indexed && samples % 2 === 1 && transparency.length === samples * 2
  const key = [0, 2, 4].map(
    (at) => ((transparency[gray ? 0 : at] << 8) | transparency[gray ? 1 : at + 1]) & mask,
  )
  const reach = Math.max(1, (samples * depth) >> 3)
  const pixels = new Uint8Array(width * height * 4)
  let from = 0
  for (const { left, top, across, down, columns, rows } of passes) {
    const rowBytes = rowBytesOf(columns)
    const lines = unfilter(raw, from, rows, rowBytes, reach)
    if (!lines) return { error: DAMAGED }
    from += rows * (rowBytes + 1)
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < columns; x++) {
        const to = ((top + y * down) * width + left + x * across) * 4
        const red = sampleAt(lines, y * rowBytes, x * samples, depth)
        if (indexed) {
          // An entry the palette lacks stays black, as the standard asks.
          pixels.set(palette.subarray(red * 3, red * 3 + 3), to)
          pixels[to + 3] = transparency[red] ?? 255
          continue
        }
        const green = gray ? red : sampleAt(lines, y * rowBytes, x * samples + 1, depth)
        const blue = gray ? red : sampleAt(lines, y * rowBytes, x * samples + 2, depth)
        const clear = keyed && red === key[0] && green === key[1] && blue === key[2]
        pixels[to] = (red >> shift) * scale
        pixels[to + 1] = (green >> shift) * scale
        pixels[to + 2] = (blue >> shift) * scale
        const alpha =
          samples % 2 === 0 ? sampleAt(lines, y * rowBytes, x * samples + samples - 1, depth) : mask
        pixels[to + 3] = clear ? 0 : (alpha >> shift) * scale
      }
    }
  }
  return { bitmap: { width, height, pixels } }
}
