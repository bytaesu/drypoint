import { expect, test } from "bun:test"
import {
  chmodSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  symlinkSync,
} from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { toAnsi } from "./ansi.ts"
import { writeArt } from "./art.ts"
import { toText } from "./text.ts"

function grid(lines: string[], foreground: number[], background: number[]) {
  return {
    columns: lines[0].length,
    rows: lines.length,
    codes: new Uint32Array(
      Array.from(lines.join(""), (character) => character.codePointAt(0) ?? 32),
    ),
    foreground: new Int32Array(foreground),
    background: new Int32Array(background),
  }
}

test("toText: drops trailing spaces and keeps leading ones", () => {
  expect(toText(grid([" a  ", "    ", "bc  "], [], []))).toBe(" a\n\nbc")
})

test("toAnsi: writes a color only where it changes", () => {
  const art = toAnsi(grid(["aab"], [0xff0000, 0xff0000, 0x0000ff], [-1, -1, -1]))
  expect(art).toBe("\x1b[38;2;255;0;0maa\x1b[38;2;0;0;255mb\x1b[0m")
})

test("toAnsi: writes a background when the cell has one", () => {
  const art = toAnsi(grid(["▀"], [0x010203], [0x040506]))
  expect(art).toBe("\x1b[38;2;1;2;3m\x1b[48;2;4;5;6m▀\x1b[0m")
})

test("writeArt: replaces the file whole and names the target when it cannot", () => {
  const folder = mkdtempSync(join(tmpdir(), "drypoint-"))
  const path = join(folder, "art.txt")
  expect(writeArt(path, "old")).toEqual({})
  expect(writeArt(path, "new")).toEqual({})
  expect(readFileSync(path, "utf8")).toBe("new\n")
  expect(readdirSync(folder)).toEqual(["art.txt"])
  const missing = join(folder, "none", "art.txt")
  expect(writeArt(missing, "art").error).toBe(
    `ENOENT: no such file or directory, open '${missing}'`,
  )
  rmSync(folder, { recursive: true })
})

test("writeArt: keeps who may read the file, and will not put a file where a link was", () => {
  const folder = mkdtempSync(join(tmpdir(), "drypoint-"))
  const path = join(folder, "private.txt")
  writeArt(path, "old")
  chmodSync(path, 0o600)
  expect(writeArt(path, "new")).toEqual({})
  expect(statSync(path).mode & 0o777).toBe(0o600)
  const link = join(folder, "link.txt")
  symlinkSync(path, link)
  expect(writeArt(link, "other").error).toBe(`${link} is not a regular file`)
  expect(readFileSync(path, "utf8")).toBe("new\n")
  rmSync(folder, { recursive: true })
})

test("writeArt: a name near the longest a folder allows still saves", () => {
  const folder = mkdtempSync(join(tmpdir(), "drypoint-"))
  expect(writeArt(join(folder, `${"a".repeat(230)}.txt`), "art")).toEqual({})
  rmSync(folder, { recursive: true })
})

test("toAnsi: gives a color back to the terminal where a cell has none", () => {
  const art = toAnsi(grid(["▀ ▄"], [0x010203, -1, 0x070809], [0x040506, -1, -1]))
  expect(art).toBe("\x1b[38;2;1;2;3m\x1b[48;2;4;5;6m▀\x1b[39m\x1b[49m \x1b[38;2;7;8;9m▄\x1b[0m")
})
