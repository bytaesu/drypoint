import { expect, test } from "bun:test"
import { gammaOf, isLost, luminanceOf } from "./tone.ts"

test.each([
  { tone: 0, want: 1 },
  { tone: 25, want: 0.5 },
  { tone: -25, want: 2 },
  { tone: 50, want: 0.25 },
])("gammaOf: tone $tone", ({ tone, want }) => {
  expect(gammaOf(tone)).toBe(want)
})

function grays(...levels: number[]) {
  return new Uint8Array(levels.flatMap((level) => [level, level, level, 255]))
}

test("luminanceOf: stretches a dull picture to the whole range", () => {
  expect(Array.from(luminanceOf(grays(100, 120, 140), 3, 0))).toEqual([0, 0.5, 1])
})

test("luminanceOf: a picture of one brightness keeps it", () => {
  expect(Array.from(luminanceOf(grays(51, 51), 2, 0))).toEqual([0.2, 0.2].map(Math.fround))
})

test("luminanceOf: what is see-through is as bright as the paper under it", () => {
  // White that cannot be seen, then gray, then white.
  const pixels = new Uint8Array([255, 255, 255, 0, 100, 100, 100, 255, 255, 255, 255, 255])
  expect(Array.from(luminanceOf(pixels, 3, 0))[0]).toBe(0)
  expect(Array.from(luminanceOf(pixels, 3, 255))[0]).toBe(1)
})

test("luminanceOf: a logo of one color stands out from the paper around it", () => {
  const pixels = new Uint8Array([0, 0, 0, 0, 200, 200, 200, 255, 200, 200, 200, 255])
  expect(Array.from(luminanceOf(pixels, 3, 0))).toEqual([0, 1, 1])
  expect(Array.from(luminanceOf(pixels, 3, 255))).toEqual([1, 0, 0])
})

test("isLost: a logo as dark as the paper is lost on it, and found on the other", () => {
  const pixels = new Uint8Array([0, 0, 0, 0, 0, 0, 0, 255, 0, 0, 0, 255])
  expect({
    onDark: isLost(pixels, luminanceOf(pixels, 3, 0), 0),
    onLight: isLost(pixels, luminanceOf(pixels, 3, 255), 255),
  }).toEqual({
    onDark: true,
    onLight: false,
  })
})

test("isLost: a picture with nothing see-through is never lost, however dark", () => {
  const pixels = new Uint8Array([0, 0, 0, 255, 0, 0, 0, 255])
  expect(isLost(pixels, luminanceOf(pixels, 2, 0), 0)).toBe(false)
})
