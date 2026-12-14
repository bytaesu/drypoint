import { expect, test } from "bun:test"
import { toAnsi } from "../export/ansi.ts"
import { toText } from "../export/text.ts"
import { convert, defaults, isColored, prepare } from "./convert.ts"

const SIZE = 96

/**
 * A white disc on a gradient from black to blue: flat areas, a soft ramp and a hard edge.
 */
function disc() {
  const pixels = new Uint8Array(SIZE * SIZE * 4)
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const inside = (x - SIZE / 2) ** 2 + (y - SIZE / 2) ** 2 < (SIZE / 3) ** 2
      const at = (y * SIZE + x) * 4
      pixels[at] = inside ? 255 : 0
      pixels[at + 1] = inside ? 255 : 0
      pixels[at + 2] = inside ? 255 : Math.round((x / SIZE) * 160)
      pixels[at + 3] = 255
    }
  }
  return prepare({
    width: SIZE,
    height: SIZE,
    pixels,
  })
}

test.each([
  { name: "ascii", settings: { ...defaults, width: 32 } },
  { name: "ascii, ramp only", settings: { ...defaults, width: 32, detail: 0 } },
  { name: "ascii, shape only", settings: { ...defaults, width: 32, detail: 100 } },
  { name: "ascii, full glyphs", settings: { ...defaults, width: 32, glyphs: "full" } },
  { name: "ascii, inverted", settings: { ...defaults, width: 32, invert: true } },
  { name: "ascii, brighter", settings: { ...defaults, width: 32, tone: 25 } },
  { name: "ascii, color", settings: { ...defaults, width: 16, color: true } },
  { name: "blocks", settings: { ...defaults, width: 16, mode: "blocks" } },
])("convert: $name", ({ settings }) => {
  const grid = convert(disc(), settings)
  const art = isColored(settings) ? toAnsi(grid).replaceAll("\x1b", "\\e") : toText(grid)
  expect(`\n${art}\n`).toMatchSnapshot()
})

test("convert: rows follow the picture's shape at two rows a column", () => {
  const { columns, rows } = convert(disc(), {
    ...defaults,
    width: 40,
  })
  expect({
    columns,
    rows,
  }).toEqual({
    columns: 40,
    rows: 20,
  })
})

test("convert: wider than the picture still fills every cell", () => {
  const { codes } = convert(disc(), {
    ...defaults,
    width: 400,
  })
  expect(codes.includes(0)).toBe(false)
})

// A solid red square in the middle of a picture that is otherwise see-through, with white hidden
// under the part that cannot be seen.
function badge() {
  const pixels = new Uint8Array(SIZE * SIZE * 4).fill(255)
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const inside = Math.abs(x - SIZE / 2) < SIZE / 4 && Math.abs(y - SIZE / 2) < SIZE / 4
      pixels.set(inside ? [200, 0, 0, 255] : [255, 255, 255, 0], (y * SIZE + x) * 4)
    }
  }
  return prepare({
    width: SIZE,
    height: SIZE,
    pixels,
  })
}

test.each([
  { name: "on a dark terminal", invert: false },
  { name: "on a light terminal", invert: true },
])("convert: what is see-through is left blank $name", ({ invert }) => {
  const { codes, foreground } = convert(badge(), {
    ...defaults,
    width: 16,
    detail: 0,
    color: true,
    invert,
  })
  const corner = String.fromCodePoint(codes[0])
  const middle = String.fromCodePoint(codes[4 * 16 + 8])
  expect({
    corner,
    middle,
    cornerColor: foreground[0],
    middleColor: foreground[4 * 16 + 8],
  }).toEqual({
    corner: " ",
    middle: "@",
    cornerColor: -1,
    middleColor: 0xc80000,
  })
})

test("convert: blocks leave a see-through half to the terminal", () => {
  const { codes, foreground, background } = convert(badge(), {
    ...defaults,
    mode: "blocks",
    width: 16,
  })
  expect(String.fromCodePoint(codes[0])).toBe(" ")
  expect(background[0]).toBe(-1)
  const middle = 4 * 16 + 8
  expect(String.fromCodePoint(codes[middle])).toBe("▀")
  expect([foreground[middle], background[middle]]).toEqual([0xc80000, 0xc80000])
})
