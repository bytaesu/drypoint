import { afterEach, beforeEach, expect, test } from "bun:test"
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { crc32, deflateSync } from "node:zlib"
import { createTestApp } from "tui"
import { defaults } from "../convert/convert.ts"
import { keys } from "./keys.ts"
import { adapt, createState, fit, open } from "./state.ts"
import { view } from "./view.ts"

const SIZE = 96

function chunk(type: string, data: Uint8Array) {
  const body = Buffer.concat([Buffer.from(type, "latin1"), data])
  const length = Buffer.alloc(4)
  length.writeUInt32BE(data.length)
  const check = Buffer.alloc(4)
  check.writeUInt32BE(crc32(body))
  return Buffer.concat([length, body, check])
}

function png(name: string, colorType: number, rows: Buffer) {
  const path = join(mkdtempSync(join(tmpdir(), "drypoint-")), name)
  writeFileSync(
    path,
    Buffer.concat([
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      chunk("IHDR", Buffer.from([0, 0, 0, SIZE, 0, 0, 0, SIZE, 8, colorType, 0, 0, 0])),
      chunk("IDAT", deflateSync(rows)),
      chunk("IEND", Buffer.alloc(0)),
    ]),
  )
  return path
}

function inDisc(x: number, y: number) {
  return (x - SIZE / 2) ** 2 + (y - SIZE / 2) ** 2 < (SIZE / 3) ** 2
}

/**
 * A white disc on black as a gray PNG, in a file for the tests to open.
 */
function disc() {
  const rows = Buffer.alloc(SIZE * (SIZE + 1))
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) rows[y * (SIZE + 1) + 1 + x] = inDisc(x, y) ? 255 : 0
  }
  return png("disc.png", 0, rows)
}

/**
 * A black disc with nothing around it, as a logo with a see-through background is.
 */
function logo() {
  const rows = Buffer.alloc(SIZE * (SIZE * 4 + 1))
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) rows[y * (SIZE * 4 + 1) + 1 + x * 4 + 3] = inDisc(x, y) ? 255 : 0
  }
  return png("logo.png", 6, rows)
}

const picture = disc()

// A save lands beside the shell, so each test gets a folder of its own to be in.
const home = process.cwd()
let folder = ""
beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), "drypoint-"))
  process.chdir(folder)
})
afterEach(() => {
  process.chdir(home)
  rmSync(folder, { recursive: true })
})

function start(columns: number, rows: number, path = picture, background = "#101014") {
  const state = createState({ ...defaults })
  if (path) open(state, path)
  const app = createTestApp({
    columns,
    rows,
    background,
    view: (frame) => {
      adapt(state, frame.background)
      fit(state, frame.rect.columns, frame.rect.rows)
      view(state, frame)
    },
    keys: (key, frame) => keys(state, key, frame),
  })
  return { state, app }
}

function screen(app: ReturnType<typeof start>["app"]) {
  return `\n${app.screen().join("\n")}\n`
}

test("ui: fits the art to an 80 by 24 window and draws no boxes", () => {
  const { state, app } = start(80, 24)
  expect({
    columns: state.grid.columns,
    rows: state.grid.rows,
  }).toEqual({
    columns: 42,
    rows: 21,
  })
  expect(screen(app)).toMatchSnapshot()
  expect(screen(app)).not.toMatch(/[┌╭│└╰]/)
})

test("ui: a wide window names the settings in full", () => {
  const { app } = start(120, 30)
  expect(app.screen().at(-2)).toContain("mode ascii")
})

test("ui: a letter focuses its setting and steps it, shift steps it back", () => {
  const { state, app } = start(80, 24)
  app.press("t")
  expect({
    focus: state.focus,
    tone: state.settings.tone,
  }).toEqual({
    focus: 2,
    tone: 2,
  })
  app.press("T")
  app.press("T")
  expect(state.settings.tone).toBe(-2)
  expect(app.screen().at(-2)).toContain("› t -2")
})

test("ui: arrows move along the strip and adjust the setting in focus", () => {
  const { state, app } = start(80, 24)
  app.press("right")
  app.press("right")
  app.press("up")
  app.press("shift+down")
  expect({
    focus: state.focus,
    detail: state.settings.detail,
  }).toEqual({
    focus: 3,
    detail: 60,
  })
})

test("ui: a width set by hand stops following the window until f", () => {
  const { state, app } = start(80, 24)
  app.press("w")
  expect(state.settings.width).toBe(44)
  app.resize(100, 30)
  expect(state.settings.width).toBe(44)
  app.press("f")
  expect(state.settings.width).toBe(54)
})

test("ui: y copies the art and says so, then the hints come back", () => {
  const { state, app } = start(80, 24)
  app.press("y")
  expect(app.copied().at(-1)).toContain("@@@")
  expect(app.screen().at(-1)).toContain(`✓ Copied  42×21`)
  app.advance(2100)
  expect(app.screen().at(-1)).toContain("? commands")
  expect(state.done).toBe(false)
})

test("ui: ? lists every command, typing narrows it and enter runs the one picked", () => {
  const { app } = start(80, 24)
  app.press("?")
  expect(screen(app)).toMatchSnapshot()
  app.type("cop")
  expect(app.screen().slice(1, 3)).toEqual([" › y   Copy the art", ""])
  app.press("enter")
  expect(app.copied().at(-1)).toContain("@@@")
  expect(app.screen().at(-1)).toContain("✓ Copied")
})

test("ui: ctrl+k opens the commands too, arrows pick and escape leaves", () => {
  const { state, app } = start(80, 24)
  app.press("ctrl+k")
  app.press("down")
  app.press("down")
  expect(app.screen()[3]).toContain("› e   Save the art")
  app.press("escape")
  expect(state.prompt).toBe("")
  expect(app.screen().at(-1)).toContain("? commands")
})

test("ui: q asks to stop", () => {
  const { state, app } = start(80, 24)
  app.press("q")
  expect(state.done).toBe(true)
})

test("ui: e saves beside the shell, says so and leaves nothing else behind", () => {
  const { state, app } = start(80, 24)
  app.press("e")
  expect(app.screen().at(-1)).toContain("› Save as  ./disc.txt")
  app.press("enter")
  expect(app.screen().at(-1)).toContain("✓ Saved  ./disc.txt")
  expect(readdirSync(".")).toEqual(["disc.txt"])
  expect(readFileSync("disc.txt", "utf8")).toContain("@@@")
  expect(state.saved).toEqual(["./disc.txt"])
})

test("ui: e asks before it replaces a file it did not write, and only y replaces it", () => {
  writeFileSync("disc.txt", "mine")
  const { state, app } = start(80, 24)
  app.press("e")
  app.press("enter")
  expect(app.screen().at(-1)).toContain("? Replace ./disc.txt?")
  app.press("n")
  expect(readFileSync("disc.txt", "utf8")).toBe("mine")
  expect(app.screen().at(-1)).toContain("? commands")
  app.press("e")
  app.press("enter")
  app.press("y")
  expect(readFileSync("disc.txt", "utf8")).toContain("@@@")
  expect(app.copied()).toEqual([])
  expect(state.saved).toEqual(["./disc.txt"])
})

test("ui: e replaces its own earlier save without asking", () => {
  const { state, app } = start(80, 24)
  app.press("e")
  app.press("enter")
  app.press("t")
  app.press("e")
  app.press("enter")
  expect(app.screen().at(-1)).toContain("✓ Saved  ./disc.txt")
  expect(state.saved).toEqual(["./disc.txt"])
})

test("ui: colored art is saved under a name that says it carries color codes", () => {
  const { app } = start(80, 24)
  app.press("c")
  app.press("e")
  app.press("enter")
  expect(app.screen().at(-1)).toContain("✓ Saved  ./disc.ansi")
  expect(readFileSync("disc.ansi", "utf8")).toContain("\x1b[38;2;")
})

test("ui: the save path can be typed over, and escape saves nothing", () => {
  const { state, app } = start(80, 24)
  app.press("e")
  app.press("ctrl+u")
  app.type("other.txt")
  app.press("enter")
  expect(readdirSync(".")).toEqual(["other.txt"])
  app.press("e")
  app.press("escape")
  expect(state.prompt).toBe("")
  expect(readdirSync(".")).toEqual(["other.txt"])
})

test("ui: with no picture it waits for one, and a dropped path opens it", () => {
  const { state, app } = start(80, 24, "")
  expect(screen(app)).toMatchSnapshot()
  expect(app.screen().at(-1)).toContain("o open")
  app.press("y")
  app.press("e")
  expect({
    copied: app.copied(),
    prompt: state.prompt,
  }).toEqual({
    copied: [],
    prompt: "",
  })
  // A terminal pastes a dropped file's path with its spaces escaped.
  app.input(`\x1b[200~${picture.replaceAll("-", "\\-")} \x1b[201~`)
  expect(state.grid.columns).toBe(42)
  expect(app.screen().at(-1)).toContain("disc.png")
})

test("ui: o takes a typed path, and says why one cannot be opened", () => {
  const { state, app } = start(80, 24, "")
  app.press("o")
  expect(app.screen().at(-1)).toContain("› Open  path to a picture")
  app.type("none.png")
  app.press("enter")
  expect(app.screen().at(-1)).toContain("✗ ENOENT")
  app.press("o")
  app.type(picture)
  app.press("enter")
  expect(state.path).toBe(picture)
})

test("ui: art wider than the window can be moved over with hjkl", () => {
  const { state, app } = start(80, 24)
  for (let presses = 0; presses < 30; presses++) app.press("w")
  expect(state.grid.columns).toBe(102)
  expect(app.screen().at(-1)).toContain("hjkl move")
  const before = app.screen()[10]
  app.press("l")
  expect({
    panX: state.panX,
    moved: app.screen()[10] !== before,
  }).toEqual({
    panX: 4,
    moved: true,
  })
  app.press("L")
  app.press("L")
  expect(state.panX).toBe(22)
  app.press("H")
  app.press("h")
  app.press("h")
  expect(state.panX).toBe(0)
})

test("ui: r puts every setting back and the width back to the window", () => {
  const { state, app } = start(80, 24)
  app.press("t")
  app.press("m")
  app.press("w")
  app.press("r")
  expect(state.settings).toEqual({
    ...defaults,
    width: 42,
  })
})

test("ui: a short window keeps the words and lets the mark go", () => {
  const { app } = start(60, 10, "")
  const shown = app.screen().join("\n")
  expect(shown).toContain("drypoint")
  expect(shown).toContain("Drop a picture here")
  expect(shown).not.toContain("@")
})

test("ui: on a light terminal the art is drawn for light paper, until i says otherwise", () => {
  const { state, app } = start(80, 24, picture, "#fafafa")
  expect(app.screen().at(-2)).toContain("i on")
  // The disc is white: on light paper it is the black around it that takes the ink.
  expect(String.fromCodePoint(state.grid.codes[0])).toBe("@")
  app.press("i")
  expect(state.settings.invert).toBe(false)
  app.press("o")
  app.type(picture)
  app.press("enter")
  expect(state.settings.invert).toBe(false)
  app.press("r")
  expect(state.settings.invert).toBe(true)
})

test("ui: a picture that would not show on the terminal is drawn for the other paper", () => {
  const { state, app } = start(80, 24, logo())
  expect(state.settings.invert).toBe(true)
  expect(app.screen().join("")).toContain("@@@")
  app.press("o")
  app.type(picture)
  app.press("enter")
  expect(state.settings.invert).toBe(false)
})

test("ui: m goes through ascii, blocks and braille", () => {
  const { state, app } = start(80, 24)
  app.press("m")
  app.press("m")
  expect(state.settings.mode).toBe("braille")
  expect(app.screen().join("")).toContain("⣿")
  app.press("m")
  expect(state.settings.mode).toBe("ascii")
})
