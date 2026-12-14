const RAMP = " .:-=+*#%@"

/**
 * The code point for a brightness from 0 to 1, darkest first.
 */
export function rampCode(level: number) {
  return RAMP.charCodeAt(Math.min(RAMP.length - 1, Math.max(0, Math.floor(level * RAMP.length))))
}
