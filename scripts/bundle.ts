// Node will not run TypeScript from inside node_modules, so npm gets one bundled file.
const { version } = await Bun.file("package.json").json()

const { success, logs } = await Bun.build({
  entrypoints: ["app.ts"],
  outdir: "dist",
  naming: "drypoint.mjs",
  target: "node",
  banner: "#!/usr/bin/env node",
  define: {
    "process.env.DRYPOINT_VERSION": JSON.stringify(version),
  },
})
for (const log of logs) console.error(log)
process.exitCode = success ? 0 : 1
