import { expect, test } from "bun:test"
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import jpeg from "jpeg-js"
import { defaults } from "../convert/convert.ts"
import { print } from "./print.ts"

test("print: replaces an output file only when told to", () => {
  const folder = mkdtempSync(join(tmpdir(), "drypoint-"))
  const picture = join(folder, "white.jpg")
  const output = join(folder, "art.txt")
  const white = jpeg.encode(
    {
      width: 16,
      height: 16,
      data: new Uint8Array(16 * 16 * 4).fill(255),
    },
    90,
  )
  writeFileSync(picture, white.data)
  writeFileSync(output, "mine")

  expect(print(picture, output, false, defaults).error).toBe(
    `${output} is already there; pass --force to replace it`,
  )
  expect(readFileSync(output, "utf8")).toBe("mine")
  expect(print(picture, output, true, defaults)).toEqual({})
  expect(readFileSync(output, "utf8")).not.toBe("mine")
  expect(print(picture, join(folder, "new.txt"), false, defaults)).toEqual({})
  rmSync(folder, { recursive: true })
})
