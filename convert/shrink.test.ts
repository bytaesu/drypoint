import { expect, test } from "bun:test"
import { shrink } from "./shrink.ts"

test("shrink: leaves a picture of a usable size as it is", () => {
  const bitmap = {
    width: 2,
    height: 1,
    pixels: new Uint8Array([1, 2, 3, 255, 4, 5, 6, 255]),
  }
  expect(shrink(bitmap)).toBe(bitmap)
})

test("shrink: averages squares, and what is see-through adds no color", () => {
  const width = 4800
  const pixels = new Uint8Array(width * 2 * 4)
  // The first square: two solid pixels, 100 and 200, over two that cannot be seen but are white.
  pixels.set([100, 100, 100, 255, 200, 200, 200, 255])
  pixels.set([255, 255, 255, 0, 255, 255, 255, 0], width * 4)
  const small = shrink({
    width,
    height: 2,
    pixels,
  })
  expect({
    width: small.width,
    height: small.height,
    first: Array.from(small.pixels.subarray(0, 4)),
  }).toEqual({
    width: 2400,
    height: 1,
    first: [150, 150, 150, 127],
  })
})
