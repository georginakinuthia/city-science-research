/**
 * Runs A and B many times with fixed seeds and saves every run.
 *
 *   npm run batch -- --seeds 20 --minutes 15
 */
import { execFile, execFileSync } from 'node:child_process'
import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { availableParallelism } from 'node:os'
import { join } from 'node:path'
import { parseArgs, promisify } from 'node:util'

import { build } from 'vite'

const { values } = parseArgs({ options: {
  seeds: { type: 'string', default: '20' },
  minutes: { type: 'string', default: '15' },
  warmup: { type: 'string', default: '2' },
  variants: { type: 'string', default: 'A,B,B_no_risk_cut,B_layout_only' },
  out: { type: 'string', default: 'results/batch' },
  jobs: { type: 'string', default: String(Math.max(1, Math.floor(availableParallelism() / 2))) },
} })
for (const key of ['seeds', 'minutes', 'jobs']) {
  if (!(Number(values[key]) > 0)) throw new Error(`--${key} must be a number above 0.`)
}
if (!(Number(values.warmup) >= 0 && Number(values.warmup) < Number(values.minutes))) {
  throw new Error('--warmup must be shorter than --minutes.')
}

const variants = values.variants.split(',')
const say = (text) => process.stdout.write(`${text}\n`)
const known = ['A', 'B', 'B_no_risk_cut', 'B_layout_only']
const unknown = variants.filter((v) => !known.includes(v))
if (unknown.length) throw new Error(`Unknown variant: ${unknown.join(', ')}. Use ${known.join(', ')}.`)

const bundle = join('node_modules', '.cache', `batch-${process.pid}`)
await build({
  configFile: false,
  logLevel: 'error',
  build: { ssr: 'scripts/batch/run-one.ts', outDir: bundle, emptyOutDir: true, copyPublicDir: false, target: 'node22',
    rollupOptions: { output: { entryFileNames: 'run-one.mjs' } } },
})

const queue = Array.from({ length: Number(values.seeds) }, (_, i) => i + 1)
  .flatMap((seed) => variants.map((variant) => ({ variant, seed })))
const total = queue.length
const results = []
const run = promisify(execFile)
const started = Date.now()
try {
  await Promise.all(Array.from({ length: Math.min(Number(values.jobs), total) }, async () => {
    for (let job = queue.shift(); job; job = queue.shift()) {
      const { stdout } = await run(process.execPath,
        [join(bundle, 'run-one.mjs'), job.variant, String(job.seed), values.minutes, values.warmup])
      results.push(JSON.parse(stdout.trim().split('\n').at(-1)))
      if (results.length % 10 === 0 || results.length === total) say(`${results.length}/${total} runs done`)
    }
  }))
} finally {
  rmSync(bundle, { recursive: true, force: true })
}

results.sort((a, b) => a.seed - b.seed || variants.indexOf(a.variant) - variants.indexOf(b.variant))
const columns = Object.keys(results[0])
mkdirSync(values.out, { recursive: true })
writeFileSync(join(values.out, 'runs.csv'),
  [columns.join(','), ...results.map((r) => columns.map((c) => r[c]).join(','))].join('\n') + '\n')
const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim()
writeFileSync(join(values.out, 'config.json'), JSON.stringify({
  seeds: Number(values.seeds), simulated_minutes: Number(values.minutes), warmup_minutes_ignored: Number(values.warmup),
  variants, code_version: git('rev-parse', '--short', 'HEAD'),
  uncommitted_changes: git('status', '--porcelain', '--', 'src', 'scripts', 'public') !== '',
}, null, 2) + '\n')
say(`Saved ${total} runs to ${values.out} in ${Math.round((Date.now() - started) / 1000)} s`)
