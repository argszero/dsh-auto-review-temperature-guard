/**
 * Run the suite against each line the peer range names.
 *
 * A peer range is a claim about what a user's installed runtime does with this
 * plugin mounted, so it is measured on the artifacts those users install: for
 * every line, this script installs that line's own `@deepseek-ai/dsh-llm` and
 * `@deepseek-ai/cordis` from the registry into `probe/line-<version>/`, copies
 * the built `lib/` and the suite beside them, and runs the same arms there.
 *
 * The floor is not probed here — it is the version `devDependencies` pins, so
 * `npm test` already runs against it.
 *
 *   node scripts/probe-lines.mjs                 # every line below
 *   node scripts/probe-lines.mjs 0.2.2-rc.5      # just the reporter's line
 */

import { execFileSync } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')

/**
 * One line, with the cordis the harness vendored at that line's release tag.
 *
 * Measured from `vendor/cordis/package.json` at each tag: `dsh-v0.2.2-alpha.2`
 * ships `4.0.6-alpha.1`, `dsh-v0.2.2-rc.5` ships `4.1.0`, and
 * `dsh-v0.2.3-alpha.3` ships `4.2.0-alpha.2`.
 */
const LINES = [
  { llm: '0.2.2-alpha.2', cordis: '4.0.6-alpha.1' },
  { llm: '0.2.2-rc.5', cordis: '4.1.0' },
  { llm: '0.2.3-alpha.3', cordis: '4.2.0-alpha.2' },
]

const only = process.argv.slice(2)
const lines = only.length === 0 ? LINES : LINES.filter(line => only.includes(line.llm))

if (lines.length === 0) {
  console.error(`no such line: ${only.join(', ')} — known: ${LINES.map(line => line.llm).join(', ')}`)
  process.exit(2)
}

if (!existsSync(join(root, 'lib/index.js'))) {
  console.error('lib/index.js is missing — run `npm run build` first')
  process.exit(2)
}

/** Run one command, inheriting stdout, and report whether it exited zero. */
function run(command, args, cwd) {
  try {
    execFileSync(command, args, { cwd, stdio: 'inherit' })
    return true
  } catch {
    return false
  }
}

let failed = 0
for (const line of lines) {
  const name = `line-${line.llm}`
  const dir = join(root, 'probe', name)
  console.log(`\n=== ${name}  (dsh-llm ${line.llm}, cordis ${line.cordis}) ===`)

  rmSync(dir, { recursive: true, force: true })
  mkdirSync(dir, { recursive: true })
  writeFileSync(join(dir, 'package.json'), `${JSON.stringify({
    name: `probe-${name}`,
    private: true,
    type: 'module',
    dependencies: {
      '@deepseek-ai/cordis': line.cordis,
      '@deepseek-ai/dsh-llm': line.llm,
    },
  }, null, 2)}\n`)

  if (!run('npm', ['install', '--no-audit', '--no-fund', '--loglevel=error'], dir)) {
    console.log(`SKIP ${name}: install failed — the line was not measured`)
    failed += 1
    continue
  }

  // The suite imports `../lib/index.js`, so both have to sit one level below
  // the probe root exactly as they do in the package.
  cpSync(join(root, 'lib'), join(dir, 'lib'), { recursive: true })
  cpSync(join(root, 'test'), join(dir, 'test'), { recursive: true })

  const installed = JSON.parse(
    readFileSync(join(dir, 'node_modules/@deepseek-ai/dsh-llm/package.json'), 'utf8'),
  ).version
  console.log(`resolved dsh-llm ${installed}`)

  if (run(process.execPath, ['--test', 'test/guard.spec.mjs'], dir)) {
    console.log(`PASS ${name}`)
  } else {
    console.log(`FAIL ${name}`)
    failed += 1
  }
}

console.log(`\n${lines.length - failed}/${lines.length} line(s) passed`)
process.exit(failed === 0 ? 0 : 1)
