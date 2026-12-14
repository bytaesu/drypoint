import type { StyleInput } from "tui"

// The terminal owns the palette and the background: the interface is the default text color at
// three weights, and hue only marks an outcome.
// Typed as the library's own style, so the native build passes each one along without a copy.
const style = (input: StyleInput) => input

export const STYLES = {
  normal: style({}),
  strong: style({ bold: true }),
  muted: style({ dim: true }),
  focus: style({
    bold: true,
    underline: true,
  }),
  ok: style({ fg: 2 }),
  failed: style({ fg: 1 }),
}

export const MARKS = { focus: "›", ask: "?", ok: "✓", failed: "✗", separator: "·" }
