import { test } from 'node:test'
import assert from 'node:assert/strict'
import { findOnset, moveFrames, snapToFrame, type Wave } from '../src/timing.ts'
import { candidate, gapDuration, type Draft } from '../src/editor.ts'
const grid = { fps: 25, pts: [] }
function bins(at: number, duration = 70, base = 0): Wave {
  // Scalar statistics for the detector, no audio synthesis.
  const rms = new Float32Array(1000).fill(base)
  rms.fill(0.19, at / 5, at / 5 + duration)
  return { start: 0, rms, peaks: rms }
}
test('suggestions track the input, never a fixed reaction delay', () => {
  assert.equal(findOnset(bins(3200), 3440, 800, 4800, grid), 3200)
  assert.equal(findOnset(bins(3200), 3295, 800, 4800, grid), 3200)
  assert.equal(findOnset(bins(3400), 3440, 800, 4800, grid), 3400)
  assert.equal(findOnset(bins(3200), 3700, 800, 4800, grid), null)
  assert.equal(findOnset(bins(3200), 2960, 800, 4800, grid), null)
})
test('silence, noise, clicks, continuous audio and double attacks yield no suggestion', () => {
  for (const wave of [null, bins(0, 0), bins(0, 1000), bins(3200, 4), bins(3200, 90, 0.025)]) {
    assert.equal(findOnset(wave, 3440, 800, 4800, grid), null)
  }
  const x = bins(3100, 22)
  x.rms.fill(0.19, 680, 730)
  assert.equal(findOnset(x, 3400, 800, 4800, grid), null)
})
test('late analysis cannot undo a manual edit or move a visual mark', () => {
  const cue = { id: '1', start: 800, end: 4800, text: 'This reveal', extra: '' }
  const base: Draft = {
    mark: 3440,
    cut: 3480,
    origin: 'release',
    suggestion: null,
    manual: true,
    loading: true,
    gapFrames: 0,
    wave: null,
    grid,
  }
  const probe = { wave: bins(3200), grid }
  const result = candidate(base, probe, cue, 4800)
  assert.equal(result.cut, 3480)
  assert.equal(result.mark, 3440)
  assert.equal(result.suggestion, 3200)
  assert.equal(
    candidate({ ...base, origin: 'frame', manual: false, cut: 3440 }, probe, cue, 4800).cut,
    3440,
  )
})
test('VFR local timestamps, constant-rate stepping, and undecodable fallback', () => {
  const vfr = { pts: [3070, 3132, 3170, 3200, 3260], fps: 25 }
  assert.equal(moveFrames(3170, 1, vfr), 3200)
  assert.equal(moveFrames(3200, -1, vfr), 3170)
  assert.equal(snapToFrame(3165, vfr), 3170)
  assert.equal(moveFrames(3200, 1, grid), 3240)
  assert.equal(moveFrames(3200, -1, { pts: [], fps: null }), 3190)
})

test('gaps follow presentation intervals and a late rate probe cannot remove a cue', () => {
  const grid = { pts: [3000, 3040, 3120, 3200, 3280, 3320], fps: 25 }
  const draft: Draft = {
    mark: 3200,
    cut: 3200,
    origin: 'frame',
    suggestion: null,
    manual: true,
    loading: false,
    gapFrames: 2,
    wave: null,
    grid,
  }
  assert.equal(gapDuration(draft), 160)
  assert.equal(gapDuration({ ...draft, cut: 3320 }), 120)
  assert.equal(gapDuration({ ...draft, cut: 3040 }), 80)
  const cue = { id: 'test', start: 3115, end: 4000, text: 'The winner', extra: '' }
  const pending = { ...draft, loading: true, grid: { pts: [], fps: null } }
  const late = candidate(pending, { grid, wave: null }, cue, cue.end)
  assert.equal(late.gapFrames, 0)
  assert.equal(late.cut, 3200)
})
