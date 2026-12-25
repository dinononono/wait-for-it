import { clamp } from './subtitles.ts'

export const BIN = 5 // ms
export type Wave = {
  start: number
  rms: Float32Array
  peaks: Float32Array // peak amplitude per millisecond, separate from 5 ms RMS
}
export type Grid = {
  // Local presentation timestamps allow unequal frame durations.
  pts: number[]
  fps: number | null
}

export const emptyGrid = (): Grid => ({ pts: [], fps: null })
export function snapToFrame(ms: number, grid: Grid) {
  const { pts, fps } = grid
  if (pts.length > 1 && ms >= pts[0] && ms <= pts.at(-1)!) {
    let lo = 0,
      hi = pts.length - 1
    while (lo < hi) {
      const mid = (lo + hi) >>> 1
      if (pts[mid] < ms) lo = mid + 1
      else hi = mid
    }
    if (!lo) return pts[0]
    return pts[lo] - ms < ms - pts[lo - 1] ? pts[lo] : pts[lo - 1]
  }
  return fps ? Math.round((Math.round((ms * fps) / 1000) * 1000) / fps) : Math.round(ms)
}

export function moveFrames(ms: number, delta: number, grid: Grid) {
  const { pts, fps } = grid
  const next = delta > 0 ? pts.findIndex((t) => t > ms) : pts.findLastIndex((t) => t < ms)
  if (next !== -1 && ms >= pts[0] && ms <= pts.at(-1)!) {
    const index = next + delta - Math.sign(delta)
    if (index >= 0 && index < pts.length) return pts[index]
  }
  if (!fps) return Math.round(ms + delta * 10)
  const f = (ms * fps) / 1000
  const ref =
    Math.abs(f - Math.round(f)) < 0.001 * fps ? Math.round(f) : delta > 0 ? Math.floor(f) : Math.ceil(f)
  return Math.round((1000 * (ref + delta)) / fps)
}

function maxOf(values: Float32Array, a: number, b: number) {
  let result = 0
  for (let i = Math.max(a, 0); i < Math.min(values.length, b); i++) result = Math.max(result, values[i])
  return result
}

/**
 * Local energy onset only. Reject continuous sound, low contrast, brief clicks,
 * multiple plausible attacks, and missing context. The release remains immutable.
 */
export function findOnset(wave: Wave | null, mark: number, start: number, end: number, grid: Grid) {
  if (!wave) return null
  const { rms, start: base } = wave
  const binAt = (ms: number) => Math.round((ms - base) / BIN)
  const first = Math.max(0, binAt(Math.max(start, mark - 450)))
  const last = Math.min(rms.length - 1, binAt(Math.min(end, mark + 150)))
  if (last <= first) return null
  const peak = maxOf(rms, first, last + 33)
  if (peak < 0.009) return null
  const threshold = Math.max(0.003, peak * 0.075)
  const candidates: number[] = []
  for (let i = first; i <= Math.min(last + 24, rms.length - 20); i++) {
    if (rms[i] < threshold || rms[i - 1] >= threshold) continue
    const body = maxOf(rms, i, i + 24)
    if (body < peak * 0.22) continue
    let active = 0
    for (let j = i; j < i + 24 && j < rms.length; j++) if (rms[j] >= threshold * 0.6) active++
    if (active < 11) continue
    // Trace faint consonants back to the quiet edge, not a constant latency offset.
    let onset = i
    const soft = Math.max(0.0016, body * 0.017)
    let quiet = 0
    for (let j = i - 1; j >= Math.max(0, i - 24); j--) {
      if (rms[j] > soft) {
        onset = j
        quiet = 0
      } else if (++quiet >= 5) break
    }
    if (onset < first || onset > last || onset < 24) continue
    const prior = maxOf(rms, onset - 24, onset - 1)
    if (prior > Math.min(0.013, body * 0.06)) continue
    // A jump in a continuous noise bed should not look like a pause.
    let noise = 0
    for (let j = onset - 24; j < onset; j++) noise += rms[j]
    if (noise / 24 > Math.min(0.005, body * 0.026)) continue
    const time = base + onset * BIN
    if (time < start + 80 || time >= end || time < mark - 450 || time > mark + 150) continue
    if (!candidates.length || time - candidates.at(-1)! >= 90) candidates.push(time)
  }
  if (candidates.length !== 1) return null
  const cut = snapToFrame(candidates[0], grid)
  return cut > start && cut < end && cut >= mark - 450 && cut <= mark + 150 ? cut : null
}

/** Draw only measured data. The caller displays a time ruler when audio is unavailable. */
export function wavePath(wave: Wave | null, from: number, to: number) {
  if (!wave || to <= from) return ''
  const { start, peaks } = wave
  const p = (time: number) => Math.floor(time - start)
  const peak = maxOf(peaks, p(from), p(to) + 1)
  if (peak < 0.0001) return ''
  const width = 500
  const heights = Array.from({ length: width + 1 }, (_, x) => {
    const i = p(from + ((to - from) * x) / width)
    const j = p(from + ((to - from) * (x + 1)) / width)
    return clamp((maxOf(peaks, i, Math.max(i + 1, j)) / peak) ** 0.8, 0, 1) * 34
  })
  const upper = heights.map((h, x) => x + ',' + (50 - h).toFixed(1))
  const lower = heights.map((h, x) => x + ',' + (50 + h).toFixed(1)).reverse()
  return 'M' + upper.join(' L') + ' L' + lower.join(' L') + ' Z'
}
