/* Deterministic regression on our encoded samples. No microphone, network or recognition model. */
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { join } from 'node:path'
import { EnergyBins } from '../src/energy.ts'
import { findOnset, snapToFrame } from '../src/timing.ts'

type Case = { file: string; target: number; begin: number; end: number; fps: number }
const root = process.env.FIXTURES || 'test-results/fixtures'
const rows: Case[] = [
  { file: 'public/samples/Race.mp4', target: 3200, begin: 800, end: 4800, fps: 25 },
  { file: 'public/samples/Mars.mp4', target: 5200, begin: 720, end: 6760, fps: 25 },
]
if (process.argv.includes('--variants'))
  rows.push(
    { file: join(root, 'alternate-30.mp4'), target: 3760, begin: 1360, end: 5200, fps: 30000 / 1001 },
    { file: join(root, 'Race.webm'), target: 3200, begin: 800, end: 4800, fps: 25 },
  )
let count = 0
for (const item of rows) {
  const { file, target, begin, end, fps } = item
  const decoded = spawnSync(
    process.env.FFMPEG || 'ffmpeg',
    ['-loglevel', 'error', '-i', file, '-vn', '-ac', '1', '-ar', '48000', '-f', 'f32le', '-'],
    { maxBuffer: 6 * 1024 * 1024 },
  )
  assert.equal(
    decoded.status,
    0,
    'Set FFMPEG or install FFmpeg, then create any requested fixtures. ' +
      (decoded.stderr?.toString('utf8') || ''),
  )
  const samples = new Float32Array(decoded.stdout.length / 4)
  new Uint8Array(samples.buffer).set(decoded.stdout)
  const bins = new EnergyBins(0, Math.ceil(samples.length / 48))
  bins.add(
    { sampleRate: 48000, numberOfChannels: 1, length: samples.length, getChannelData: () => samples },
    0,
  )
  const wave = bins.wave()
  assert.ok(wave)
  const grid = { fps, pts: [] }
  const expected = snapToFrame(target, grid)
  let hits = 0
  for (let offset = -100; offset <= 400; offset += 10) {
    const mark = target + offset
    const proposed = findOnset(wave, mark, begin, end, grid)
    assert.equal(proposed, expected, file + ' at mark ' + mark + ' ms')
    hits++
  }
  for (const offset of [-240, 600])
    assert.equal(
      findOnset(wave, target + offset, begin, end, grid),
      null,
      file + ' should decline a distant mark',
    )
  count += hits
  console.log(
    file + ' • ' + hits + ' offset checks • expected ' + expected + ' ms • two distant marks left alone',
  )
}
console.log(
  'PASS: ' +
    count +
    ' deterministic input offsets across ' +
    rows.length +
    ' files. These share two spoken reveals. The sweep tests timing consistency on those examples only.',
)
