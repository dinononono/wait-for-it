// Each full run owns its own scratch directory. Keep it only when requested.
// Do not remove an existing folder or reuse another run's fixtures.
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'

const root = mkdtempSync(join(tmpdir(), 'wait-for-it-'))
function run(script, ...args) {
  const env = {
    ...process.env,
    FIXTURES: join(root, 'fixtures'),
    QA_DIR: join(root, script.split('/').pop().split('.')[0]),
  }
  const command = script.endsWith('.ts') ? ['--import', 'tsx', script] : [script]
  const result = spawnSync(process.execPath, [...command, ...args], { env, stdio: 'inherit' })
  if (result.status !== 0) throw result.error || new Error('Failed ' + script)
}
try {
  run('tests/fixtures.mjs')
  run('tests/measure.ts', '--variants')
  for (const name of [
    'browser',
    'served',
    'start',
    'nudge',
    'first-run',
    'touch',
    'advanced',
    'edits',
    'drop',
    'layout',
  ]) {
    run('tests/' + name + '.mjs')
  }
} finally {
  if (process.env.KEEP_QA === '1') console.log('Local review files in', root)
  else rmSync(root, { recursive: true, force: true, maxRetries: 3 })
}
