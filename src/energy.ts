import { BIN, type Wave } from './timing.ts'

/** RMS for the detector and per-millisecond peaks for the display. */
export class EnergyBins {
  sum: Float32Array
  peaks: Float32Array
  count: Uint32Array
  start: number
  constructor(start: number, end: number) {
    this.start = start
    const size = Math.ceil((end - start) / BIN)
    this.sum = new Float32Array(size)
    this.peaks = new Float32Array(size * BIN)
    this.count = new Uint32Array(size)
  }
  add(
    buffer: Pick<AudioBuffer, 'numberOfChannels' | 'length' | 'sampleRate' | 'getChannelData'>,
    seconds: number,
  ) {
    const first = (seconds * 1000 - this.start) / BIN
    const rate = 1000 / (buffer.sampleRate * BIN)
    const begin = Math.max(0, Math.ceil(-first / rate))
    const end = Math.min(buffer.length, Math.ceil((this.sum.length - first) / rate))
    // Sum energy, not channel amplitudes, so out-of-phase clips stay audible.
    for (let channel = 0; channel < Math.min(8, buffer.numberOfChannels); channel++) {
      const data = buffer.getChannelData(channel)
      for (let i = begin; i < end; i++) {
        const idx = Math.floor(first + i * rate + 1e-6)
        const x = data[i]
        this.sum[idx] += x * x
        this.count[idx]++
        const ms = Math.floor((first + i * rate) * BIN + 1e-6)
        if (Math.abs(x) > this.peaks[ms]) this.peaks[ms] = Math.abs(x)
      }
    }
  }
  wave(): Wave | null {
    if (!this.count.some(Boolean)) return null
    const rms = this.sum.map((value, i) => Math.sqrt(value / Math.max(1, this.count[i])))
    return { start: this.start, rms, peaks: this.peaks }
  }
}
