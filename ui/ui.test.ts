import { afterEach, beforeEach, expect, test } from "bun:test"
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { createTestApp } from "tui"
import { defaults, prepare } from "../convert/convert.ts"
import { keys } from "./keys.ts"
import { createState, fit } from "./state.ts"
import { view } from "./view.ts"

const SIZE = 96

function disc() {
  const pixels = new Uint8Array(SIZE * SIZE * 4)
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const inside = (x - SIZE / 2) ** 2 + (y - SIZE / 2) ** 2 < (SIZE / 3) ** 2
      pixels.fill(inside ? 255 : 0, (y * SIZE + x) * 4, (y * SIZE + x) * 4 + 3)
      pixels[(y * SIZE + x) * 4 + 3] = 255
    }
  }
  return prepare({
    width: SIZE,
    height: SIZE,
    pixels,
  })
}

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

function open(columns: number, rows: number) {
  const state = createState("disc.png", disc(), { ...defaults })
  const app = createTestApp({
    columns,
    rows,
    view: (frame) => {
      fit(state, frame.rect.columns, frame.rect.rows)
      view(state, frame)
    },
    keys: (key, frame) => keys(state, key, frame),
  })
  return { state, app }
}

function screen(app: ReturnType<typeof open>["app"]) {
  return `\n${app.screen().join("\n")}\n`
}

test("ui: fits the art to an 80 by 24 window and draws no boxes", () => {
  const { state, app } = open(80, 24)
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
  const { app } = open(120, 30)
  expect(app.screen().at(-2)).toContain("mode ascii")
})

test("ui: a letter focuses its setting and steps it, shift steps it back", () => {
  const { state, app } = open(80, 24)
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
  const { state, app } = open(80, 24)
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
  const { state, app } = open(80, 24)
  app.press("w")
  expect(state.settings.width).toBe(44)
  app.resize(100, 30)
  expect(state.settings.width).toBe(44)
  app.press("f")
  expect(state.settings.width).toBe(54)
})

test("ui: y copies the art and says so, then the hints come back", () => {
  const { state, app } = open(80, 24)
  app.press("y")
  expect(app.copied().at(-1)).toContain("@@@")
  expect(app.screen().at(-1)).toContain(`✓ Copied  42×21`)
  app.advance(2100)
  expect(app.screen().at(-1)).toContain("? help")
  expect(state.done).toBe(false)
})

test("ui: ? shows the keys and any key puts the art back", () => {
  const { app } = open(80, 24)
  app.press("?")
  expect(screen(app)).toMatchSnapshot()
  app.press("x")
  expect(app.screen().join("")).toContain("@@@")
})

test("ui: q asks to stop", () => {
  const { state, app } = open(80, 24)
  app.press("q")
  expect(state.done).toBe(true)
})

test("ui: e saves beside the shell, says so and leaves nothing else behind", () => {
  const { state, app } = open(80, 24)
  app.press("e")
  expect(app.screen().at(-1)).toContain("✓ Saved  ./disc.txt")
  expect(readdirSync(".")).toEqual(["disc.txt"])
  expect(readFileSync("disc.txt", "utf8")).toContain("@@@")
  expect(state.saved).toEqual(["disc.txt"])
})

test("ui: e asks before it replaces a file it did not write, and only y replaces it", () => {
  writeFileSync("disc.txt", "mine")
  const { state, app } = open(80, 24)
  app.press("e")
  expect(app.screen().at(-1)).toContain("? Replace ./disc.txt?")
  app.press("n")
  expect(readFileSync("disc.txt", "utf8")).toBe("mine")
  expect(app.screen().at(-1)).toContain("? help")
  app.press("e")
  app.press("y")
  expect(readFileSync("disc.txt", "utf8")).toContain("@@@")
  expect(app.copied()).toEqual([])
  expect(state.saved).toEqual(["disc.txt"])
})

test("ui: e replaces its own earlier save without asking", () => {
  const { state, app } = open(80, 24)
  app.press("e")
  app.press("t")
  app.press("e")
  expect(app.screen().at(-1)).toContain("✓ Saved  ./disc.txt")
  expect(state.saved).toEqual(["disc.txt"])
})

test("ui: colored art is saved under a name that says it carries color codes", () => {
  const { app } = open(80, 24)
  app.press("c")
  app.press("e")
  expect(app.screen().at(-1)).toContain("✓ Saved  ./disc.ansi")
  expect(readFileSync("disc.ansi", "utf8")).toContain("\x1b[38;2;")
})
