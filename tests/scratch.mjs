// Never remove a caller's directory. Only reap paths that this process created.
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

export function scratch() {
  if (process.env.QA_DIR) return process.env.QA_DIR
  const path = mkdtempSync(join(tmpdir(), 'wait-for-it-'))
  process.once('exit', () => {
    if (process.env.KEEP_QA === '1') console.log('Local review files in', path)
    else rmSync(path, { recursive: true, force: true, maxRetries: 3 })
  })
  return path
}
