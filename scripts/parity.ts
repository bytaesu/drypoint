// The tests run on Bun and the program ships twice, as `node app.ts` and as the native binary.
// This draws a few pictures and checks that both print the same art for each of them.
//
//     bun run build && node scripts/parity.ts
import { spawnSync } from "node:child_process"
import { mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { crc32, deflateSync } from "node:zlib"

const SIZE = 160
const OPTIONS = [
  [],
  ["--detail", "100", "--glyphs", "full"],
  ["--color", "--tone=-20"],
  ["--mode", "blocks"],
  ["--mode", "braille", "--invert"],
  ["-w", "200"],
]

function chunk(type: string, data: Uint8Array) {
  const body = Buffer.concat([Buffer.from(type, "latin1"), data])
  const length = Buffer.alloc(4)
  length.writeUInt32BE(data.length)
  const check = Buffer.alloc(4)
  check.writeUInt32BE(crc32(body))
  return Buffer.concat([length, body, check])
}

/**
 * An RGBA PNG whose every pixel comes from `paint`.
 */
function png(paint: (x: number, y: number) => number[]) {
  const rows = Buffer.alloc(SIZE * (SIZE * 4 + 1))
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) rows.set(paint(x, y), y * (SIZE * 4 + 1) + 1 + x * 4)
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", Buffer.from([0, 0, 0, SIZE, 0, 0, 0, SIZE, 8, 6, 0, 0, 0])),
    chunk("IDAT", deflateSync(rows)),
    chunk("IEND", Buffer.alloc(0)),
  ])
}

const far = (x: number, y: number) => Math.hypot(x - SIZE / 2, y - SIZE / 2) / (SIZE / 2)
const PICTURES = [
  { name: "gradient.png", paint: (x: number, y: number) => [x * 1.5, y * 1.5, 255 - x, 255] },
  {
    name: "rings.png",
    paint: (x: number, y: number) => [0, 0, 0, far(x, y) % 0.3 < 0.15 ? 255 : 0],
  },
  {
    name: "glow.png",
    paint: (x: number, y: number) => [255, 200, 80, 255 * Math.max(0, 1 - far(x, y))],
  },
]

const folder = mkdtempSync(join(tmpdir(), "drypoint-parity-"))
let differing = 0
for (const { name, paint } of PICTURES) {
  const path = join(folder, name)
  writeFileSync(path, png(paint))
  for (const options of OPTIONS) {
    const args = [path, "--print", ...options]
    const fromNode = spawnSync("node", ["app.ts", ...args]).stdout
    const fromBinary = spawnSync("dist/drypoint", args).stdout
    if (fromNode.length > 0 && fromNode.equals(fromBinary)) continue
    differing++
    console.error(`differs: ${name} ${options.join(" ")}`)
  }
}
rmSync(folder, { recursive: true })
console.log(
  `${PICTURES.length * OPTIONS.length - differing} of ${PICTURES.length * OPTIONS.length} the same`,
)
process.exitCode = differing === 0 ? 0 : 1
