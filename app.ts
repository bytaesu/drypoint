import { styleText } from "node:util"
import { runApp } from "tui"
import { parse } from "./cli/args.ts"
import { print } from "./cli/print.ts"
import { USAGE } from "./cli/usage.ts"
import { keys } from "./ui/keys.ts"
import { adapt, createState, fit, open } from "./ui/state.ts"
import { view } from "./ui/view.ts"

// Stamped at build time with --define; a run from source says "dev".
const VERSION = process.env.DRYPOINT_VERSION ?? "dev"

// A file's name is its sender's to choose: no control or direction mark in one reaches the
// terminal as itself, where it could clear the screen or write to the clipboard.
function plain(text: string) {
  return text.replace(/[\p{Cc}\p{Cf}]/gu, "?")
}

function fail(message: string, code: number) {
  console.error(`drypoint: ${plain(message)}`)
  return code
}

async function main() {
  const { options, error } = parse(process.argv.slice(2))
  if (!options) return fail(error, 2)
  if (options.help) {
    console.log(USAGE)
    return 0
  }
  if (options.version) {
    console.log(`drypoint ${VERSION}`)
    return 0
  }
  const interactive = process.stdin.isTTY && process.stdout.isTTY
  // A pipe or a file wants the art itself; only a terminal gets the interface.
  if (options.print || options.output || options.path === "-" || !interactive) {
    if (!options.path) return fail("which picture? try: drypoint photo.jpg", 2)
    const { error: failure } = print(options.path, options.output, options.force, options.settings)
    return failure ? fail(failure, 1) : 0
  }

  const state = createState(options.settings)
  if (options.path) {
    const { error: unread } = open(state, options.path)
    if (unread) return fail(unread, 1)
  }
  const app = runApp({
    view: (frame) => {
      adapt(state, frame.background)
      fit(state, frame.rect.columns, frame.rect.rows)
      view(state, frame)
    },
    keys: (key, frame) => {
      const handled = keys(state, key, frame)
      if (state.done) app.stop()
      return handled
    },
  })
  const code = await app.done()
  // The screen takes its messages with it, so what was saved is said again where it stays.
  const mark = styleText("green", "✓", { stream: process.stderr })
  for (const path of state.saved) console.error(`${mark} Saved           ${plain(path)}`)
  return code
}

// A reader that has seen enough, as head has after its lines, is no failure.
process.stdout.on("error", (error: NodeJS.ErrnoException) => {
  if (error.code !== "EPIPE") throw error
  process.exit()
})

// Not process.exit(): it can cut off art still being written to a pipe.
process.exitCode = await main()
