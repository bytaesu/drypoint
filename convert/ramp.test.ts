import { expect, test } from "bun:test"
import { rampCode } from "./ramp.ts"

test.each([
  { name: "black", level: 0, want: " " },
  { name: "below black", level: -0.2, want: " " },
  { name: "mid gray", level: 0.5, want: "+" },
  { name: "white", level: 1, want: "@" },
  { name: "above white", level: 1.4, want: "@" },
])("rampCode: $name", ({ level, want }) => {
  expect(String.fromCharCode(rampCode(level))).toBe(want)
})
