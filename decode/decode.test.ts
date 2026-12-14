import { expect, test } from "bun:test"
import { mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { crc32, deflateSync } from "node:zlib"
import jpeg from "jpeg-js"
import { decode, load } from "./decode.ts"

const SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]

function chunk(type: string, data: Uint8Array) {
  const body = Buffer.concat([Buffer.from(type, "latin1"), data])
  const length = Buffer.alloc(4)
  length.writeUInt32BE(data.length)
  const check = Buffer.alloc(4)
  check.writeUInt32BE(crc32(body))
  return Buffer.concat([length, body, check])
}

/**
 * A PNG two pixels wide and one tall, from one unfiltered row of samples.
 */
function png(colorType: number, depth: number, row: number[], extra: Buffer[] = [], interlace = 0) {
  const header = Buffer.from([0, 0, 0, 2, 0, 0, 0, 1, depth, colorType, 0, 0, interlace])
  return Buffer.concat([
    Buffer.from(SIGNATURE),
    chunk("IHDR", header),
    ...extra,
    chunk("IDAT", deflateSync(Buffer.from([0, ...row]))),
    chunk("IEND", Buffer.alloc(0)),
  ])
}

const PLTE = chunk("PLTE", Buffer.from([9, 8, 7, 6, 5, 4]))

const pngs = [
  { name: "gray", bytes: png(0, 8, [10, 200]), want: [10, 10, 10, 255, 200, 200, 200, 255] },
  { name: "RGB", bytes: png(2, 8, [1, 2, 3, 4, 5, 6]), want: [1, 2, 3, 255, 4, 5, 6, 255] },
  { name: "RGBA", bytes: png(6, 8, [1, 2, 3, 9, 4, 5, 6, 8]), want: [1, 2, 3, 9, 4, 5, 6, 8] },
  {
    name: "gray with alpha",
    bytes: png(4, 8, [10, 7, 200, 8]),
    want: [10, 10, 10, 7, 200, 200, 200, 8],
  },
  {
    name: "16-bit RGB keeps the high byte",
    bytes: png(2, 16, [1, 99, 2, 99, 3, 99, 4, 99, 5, 99, 6, 99]),
    want: [1, 2, 3, 255, 4, 5, 6, 255],
  },
  {
    name: "palette with transparency",
    bytes: png(3, 8, [1, 0], [PLTE, chunk("tRNS", Buffer.from([50]))]),
    want: [6, 5, 4, 255, 9, 8, 7, 50],
  },
  {
    name: "palette entry that is missing comes out black",
    bytes: png(3, 8, [1, 7], [PLTE]),
    want: [6, 5, 4, 255, 0, 0, 0, 255],
  },
  {
    name: "1-bit gray spreads over the whole range",
    bytes: png(0, 1, [0b10000000]),
    want: [255, 255, 255, 255, 0, 0, 0, 255],
  },
  {
    name: "2-bit gray",
    bytes: png(0, 2, [0b01100000]),
    want: [85, 85, 85, 255, 170, 170, 170, 255],
  },
  {
    name: "4-bit palette",
    bytes: png(3, 4, [0x10], [PLTE]),
    want: [6, 5, 4, 255, 9, 8, 7, 255],
  },
  {
    name: "gray with one see-through level",
    bytes: png(0, 8, [10, 200], [chunk("tRNS", Buffer.from([0, 10]))]),
    want: [10, 10, 10, 0, 200, 200, 200, 255],
  },
  {
    name: "16-bit RGB with one see-through color, matched on both bytes",
    bytes: png(
      2,
      16,
      [1, 99, 2, 99, 3, 99, 1, 99, 2, 99, 3, 98],
      [chunk("tRNS", Buffer.from([1, 99, 2, 99, 3, 99]))],
    ),
    want: [1, 2, 3, 0, 1, 2, 3, 255],
  },
  {
    // Two passes of Adam7 reach a picture this small: one pixel each, each with its filter byte.
    name: "interlaced",
    bytes: png(2, 8, [1, 2, 3, 0, 4, 5, 6], [], 1),
    want: [1, 2, 3, 255, 4, 5, 6, 255],
  },
]

test.each(pngs)("decode: PNG $name", ({ bytes, want }) => {
  const { bitmap } = decode(bytes)
  expect({
    width: bitmap?.width,
    height: bitmap?.height,
  }).toEqual({
    width: 2,
    height: 1,
  })
  expect(Array.from(bitmap?.pixels ?? [])).toEqual(want)
})

test("decode: PNG filters undo to the same pixels as an unfiltered row", () => {
  // Sub filter: each byte is stored as the difference from the pixel to its left.
  const sub = Buffer.concat([
    Buffer.from(SIGNATURE),
    chunk("IHDR", Buffer.from([0, 0, 0, 2, 0, 0, 0, 1, 8, 2, 0, 0, 0])),
    chunk("IDAT", deflateSync(Buffer.from([1, 10, 20, 30, 5, 5, 5]))),
    chunk("IEND", Buffer.alloc(0)),
  ])
  expect(Array.from(decode(sub).bitmap?.pixels ?? [])).toEqual([10, 20, 30, 255, 15, 25, 35, 255])
})

function patched(bytes: Buffer, at: number, value: number) {
  const copy = Buffer.from(bytes)
  copy[at] = value
  return copy
}

const sized = (width: number[]) =>
  Buffer.concat([
    Buffer.from(SIGNATURE),
    chunk("IHDR", Buffer.from([...width, 0, 0, 0xff, 0xff, 8, 0, 0, 0, 0])),
    chunk("IEND", Buffer.alloc(0)),
  ])

const DAMAGED = "PNG data is damaged"
const refused = [
  { name: "PNG cut short", bytes: png(2, 8, [1, 2, 3]), want: DAMAGED },
  { name: "PNG with only its first bytes", bytes: Buffer.from(SIGNATURE), want: DAMAGED },
  { name: "PNG with a wrong signature", bytes: patched(png(0, 8, [1, 2]), 5, 0), want: DAMAGED },
  { name: "PNG with a wrong checksum", bytes: patched(png(0, 8, [1, 2]), 29, 0), want: DAMAGED },
  { name: "PNG with a depth its color type cannot have", bytes: png(2, 4, [1]), want: DAMAGED },
  {
    name: "PNG with a filter there is no such",
    bytes: Buffer.concat([
      Buffer.from(SIGNATURE),
      chunk("IHDR", Buffer.from([0, 0, 0, 2, 0, 0, 0, 1, 8, 0, 0, 0, 0])),
      chunk("IDAT", deflateSync(Buffer.from([5, 1, 2]))),
      chunk("IEND", Buffer.alloc(0)),
    ]),
    want: DAMAGED,
  },
  { name: "PNG palette without its colors", bytes: png(3, 8, [1, 0]), want: DAMAGED },
  { name: "PNG no wider than nothing", bytes: sized([0, 0, 0, 0]), want: DAMAGED },
  {
    name: "PNG with a chunk it cannot do without",
    bytes: png(0, 8, [1, 2], [chunk("NEED", Buffer.alloc(0))]),
    want: DAMAGED,
  },
  {
    name: "PNG that unfolds past its size",
    bytes: Buffer.concat([
      Buffer.from(SIGNATURE),
      chunk("IHDR", Buffer.from([0, 0, 0, 2, 0, 0, 0, 1, 8, 0, 0, 0, 0])),
      chunk("IDAT", deflateSync(Buffer.alloc(1 << 20))),
      chunk("IEND", Buffer.alloc(0)),
    ]),
    want: DAMAGED,
  },
  {
    name: "PNG claiming more than it could hold",
    bytes: sized([0, 0, 0xff, 0xff]),
    want: "PNG is too large",
  },
  {
    name: "JPEG cut short",
    bytes: Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 16]),
    want: "JPEG data is damaged or of a kind this cannot read",
  },
  { name: "another format", bytes: Buffer.from("GIF89a"), want: "not a PNG or JPEG" },
  { name: "empty file", bytes: Buffer.alloc(0), want: "not a PNG or JPEG" },
]

test.each(refused)("decode: refuses $name", ({ bytes, want }) => {
  expect(decode(bytes).error).toBe(want)
})

test("decode: JPEG comes back close to what was encoded", () => {
  const data = new Uint8Array(8 * 8 * 4).fill(255)
  for (let pixel = 0; pixel < 32; pixel++) data.set([200, 40, 40, 255], pixel * 4)
  const { bitmap } = decode(
    jpeg.encode(
      {
        width: 8,
        height: 8,
        data,
      },
      95,
    ).data,
  )
  expect({
    width: bitmap?.width,
    height: bitmap?.height,
  }).toEqual({
    width: 8,
    height: 8,
  })
  expect(Math.abs((bitmap?.pixels[0] ?? 0) - 200)).toBeLessThan(12)
  expect(Math.abs((bitmap?.pixels[63 * 4 + 1] ?? 0) - 255)).toBeLessThan(12)
})

test("decode: JPEG is turned the way its Exif orientation says", () => {
  // 16 wide and 8 tall, white on the left; orientation 6 means the camera was turned a quarter.
  const data = new Uint8Array(16 * 8 * 4).fill(255)
  for (let pixel = 0; pixel < 16 * 8; pixel++) {
    if (pixel % 16 >= 8) data.set([0, 0, 0], pixel * 4)
  }
  const plain = jpeg.encode(
    {
      width: 16,
      height: 8,
      data,
    },
    95,
  ).data
  const exif = Buffer.concat([
    Buffer.from([0xff, 0xe1, 0, 34, 0x45, 0x78, 0x69, 0x66, 0, 0]),
    Buffer.from([0x4d, 0x4d, 0, 42, 0, 0, 0, 8, 0, 1]),
    Buffer.from([0x01, 0x12, 0, 3, 0, 0, 0, 1, 0, 6, 0, 0, 0, 0, 0, 0]),
  ])
  const { bitmap } = decode(Buffer.concat([plain.subarray(0, 2), exif, plain.subarray(2)]))
  expect({
    width: bitmap?.width,
    height: bitmap?.height,
  }).toEqual({
    width: 8,
    height: 16,
  })
  expect(bitmap?.pixels[0]).toBeGreaterThan(240)
  expect(bitmap?.pixels[15 * 8 * 4]).toBeLessThan(15)
})

test("load: refuses what would be read or drawn without end", () => {
  const folder = mkdtempSync(join(tmpdir(), "drypoint-"))
  // One pixel wide and 200 tall: the rows a picture asks for grow with its height over its width.
  const sliver = join(folder, "sliver.png")
  writeFileSync(
    sliver,
    Buffer.concat([
      Buffer.from(SIGNATURE),
      chunk("IHDR", Buffer.from([0, 0, 0, 1, 0, 0, 0, 200, 8, 0, 0, 0, 0])),
      chunk("IDAT", deflateSync(Buffer.alloc(400))),
      chunk("IEND", Buffer.alloc(0)),
    ]),
  )
  expect(load(sliver).error).toBe(`${sliver}: too tall and thin to draw`)
  expect(load(folder).error).toBe(`${folder} is not a regular file`)
  expect(load(join(folder, "none.png")).error).toStartWith("ENOENT: no such file or directory")
  rmSync(folder, { recursive: true })
})
