import { parseArgs } from "node:util"
import { defaults, GLYPH_SETS, LIMITS, MODES } from "../convert/convert.ts"

const config = {
  allowPositionals: true,
  options: {
    width: { type: "string", short: "w" },
    mode: { type: "string" },
    tone: { type: "string" },
    detail: { type: "string" },
    glyphs: { type: "string" },
    color: { type: "boolean" },
    invert: { type: "boolean" },
    output: { type: "string", short: "o" },
    force: { type: "boolean", short: "f" },
    print: { type: "boolean" },
    help: { type: "boolean", short: "h" },
    version: { type: "boolean" },
  },
} as const

const nothing = {
  path: "",
  output: "",
  force: false,
  print: false,
  help: false,
  version: false,
  settings: defaults,
}

function read(args: string[]) {
  try {
    const { values, positionals } = parseArgs({
      ...config,
      args,
    })
    return { values, positionals }
  } catch (error) {
    // Node's first sentence names what is wrong; the rest is advice about its own syntax.
    const [first] = (error as Error).message.split(/\.\s/)
    return { error: first[0].toLowerCase() + first.slice(1) }
  }
}

function numberIn(name: string, text: string, { min, max }: { min: number; max: number }) {
  const value = Number(text)
  // Number() alone would also take 1e2, 0x10 and a blank.
  if (!/^-?\d+$/.test(text) || value < min || value > max) {
    return { error: `--${name} takes a whole number from ${min} to ${max}, not "${text}"` }
  }
  return { value }
}

function oneOf(name: string, text: string, choices: string[]) {
  if (!choices.includes(text))
    return {
      error: `--${name} is ${choices.slice(0, -1).join(", ")} or ${choices.at(-1)}, not "${text}"`,
    }
  return { value: text }
}

/**
 * What the command line asks for, or the first thing wrong with it.
 */
export function parse(args: string[]) {
  // Asking for help or the version is answered whatever else the line gets wrong.
  const { values: asked } = parseArgs({
    ...config,
    args,
    strict: false,
  })
  if (asked.help === true) return { options: { ...nothing, help: true } }
  if (asked.version === true) return { options: { ...nothing, version: true } }

  const { values, positionals, error } = read(args)
  if (!values) return { error }
  if (positionals.length > 1)
    return { error: `one picture at a time: ${positionals.join(" and ")}` }

  const settings = { ...defaults, color: values.color ?? false, invert: values.invert ?? false }
  for (const name of ["mode", "glyphs"] as const) {
    const text = values[name]
    if (text === undefined) continue
    const { value, error } = oneOf(name, text, name === "mode" ? MODES : GLYPH_SETS)
    if (value === undefined) return { error }
    settings[name] = value
  }
  for (const name of ["width", "tone", "detail"] as const) {
    const text = values[name]
    if (text === undefined) continue
    const { value, error } = numberIn(name, text, LIMITS[name])
    if (value === undefined) return { error }
    settings[name] = value
  }
  return {
    options: {
      ...nothing,
      path: positionals[0] ?? "",
      output: values.output ?? "",
      force: values.force ?? false,
      print: values.print ?? false,
      settings,
    },
  }
}
