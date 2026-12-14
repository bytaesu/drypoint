import { expect, test } from "bun:test"
import { defaults } from "../convert/convert.ts"
import { parse } from "./args.ts"

const base = { path: "a.png", output: "", force: false, print: false, help: false, version: false }

test.each([
  { name: "a path alone", args: ["a.png"], want: base, settings: {} },
  { name: "short width", args: ["a.png", "-w", "100"], want: base, settings: { width: 100 } },
  { name: "inline value", args: ["--width=80", "a.png"], want: base, settings: { width: 80 } },
  { name: "negative tone", args: ["a.png", "--tone=-20"], want: base, settings: { tone: -20 } },
  {
    name: "mode and glyphs",
    args: ["a.png", "--mode", "blocks", "--glyphs", "full"],
    want: base,
    settings: { mode: "blocks", glyphs: "full" },
  },
  {
    name: "switches",
    args: ["a.png", "--color", "--invert", "--print"],
    want: { ...base, print: true },
    settings: { color: true, invert: true },
  },
  {
    name: "output",
    args: ["a.png", "-o", "a.txt"],
    want: { ...base, output: "a.txt" },
    settings: {},
  },
  {
    name: "output over a file that is there",
    args: ["a.png", "-o", "a.txt", "--force"],
    want: { ...base, output: "a.txt", force: true },
    settings: {},
  },
  {
    name: "help without a path",
    args: ["-h"],
    want: { ...base, path: "", help: true },
    settings: {},
  },
])("parse: $name", ({ args, want, settings }) => {
  expect(parse([...args]).options).toEqual({
    ...want,
    settings: { ...defaults, ...settings },
  })
})

test.each([
  { name: "unknown option", args: ["--nope"], want: "unknown option '--nope'" },
  {
    name: "missing value",
    args: ["a.png", "--width"],
    want: "option '-w, --width <value>' argument missing",
  },
  {
    name: "a value that looks like an option",
    args: ["a.png", "--tone", "-20"],
    want: "option '--tone' argument is ambiguous",
  },
  { name: "width in another notation", args: ["-w", "1e2"], want: 'not "1e2"' },
  {
    name: "width too small",
    args: ["-w", "3"],
    want: '--width takes a whole number from 8 to 400, not "3"',
  },
  { name: "width not a number", args: ["-w", "wide"], want: 'not "wide"' },
  {
    name: "unknown mode",
    args: ["--mode", "edges"],
    want: '--mode is ascii, blocks or braille, not "edges"',
  },
  {
    name: "two pictures",
    args: ["a.png", "b.png"],
    want: "one picture at a time: a.png and b.png",
  },
])("parse: refuses $name", ({ args, want }) => {
  expect(parse([...args]).error).toEndWith(want)
})

test.each([
  { name: "help", args: ["a.png", "b.png", "--nope", "-h"], want: { help: true, version: false } },
  { name: "the version", args: ["--version", "-w", "3"], want: { help: false, version: true } },
])("parse: $name is answered whatever else is wrong", ({ args, want }) => {
  expect(parse([...args]).options).toMatchObject(want)
})

test("parse: after --, a name that starts with a dash is a picture", () => {
  expect(parse(["--", "--help"]).options).toMatchObject({
    path: "--help",
    help: false,
  })
})
