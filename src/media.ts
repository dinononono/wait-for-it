import {
  Input,
  BlobSource,
  AudioBufferSink,
  EncodedPacketSink,
  MP4,
  QTFF,
  WEBM,
  MATROSKA,
  OGG,
  type InputVideoTrack,
  type InputAudioTrack,
} from 'mediabunny'
import { EnergyBins } from './energy.ts'
import { BIN, type Grid, type Wave } from './timing.ts'
import { parseSrt, readSrtFile, type Cue, type SubtitleFile } from './subtitles.ts'

import type { Sample } from './samples.ts'
export type Project = {
  name: string
  subName: string
  sample?: Sample
  file: Blob
  url: string
  duration: number
  size: [number, number]
  srt: SubtitleFile
  inspector: Inspector
}
export type Probe = { wave: Wave | null; grid: Grid }

declare global {
  interface Window {
    embeddedSamples?: Record<string, string>
  }
}

async function sampleFile(name: string) {
  if (window.embeddedSamples?.[name]) {
    const data = window.embeddedSamples[name]
    const bytes = Uint8Array.from(atob(data), (s) => s.charCodeAt(0))
    return new Blob([bytes], { type: name.endsWith('.mp4') ? 'video/mp4' : 'application/x-subrip' })
  }
  const response = await fetch('./samples/' + name)
  if (!response.ok) throw new Error('The sample couldn’t load. Open local files or try again.')
  return response.blob()
}

export const sampleProject = async (name: Sample) => {
  const [file, captions] = await Promise.all([sampleFile(name + '.mp4'), sampleFile(name + '.srt')])
  return project(file, name + '.mp4', parseSrt(await captions.text()), name + '.srt', name)
}

export async function localProject(file: File | Blob, name: string, sub: File) {
  return project(file, name, await readSrtFile(sub), sub.name)
}

export function disposeProject(p: Project) {
  URL.revokeObjectURL(p.url)
  p.inspector.close()
}

// Validate before replacing the old session, so import errors never wipe work.
async function project(
  file: Blob,
  name: string,
  srt: SubtitleFile,
  subName: string,
  sample?: Sample,
): Promise<Project> {
  if (!file.size) throw new Error('This video is empty. Choose a different file.')
  const url = URL.createObjectURL(file)
  const video = document.createElement('video')
  video.muted = true
  video.playsInline = true
  video.preload = 'auto'
  try {
    await new Promise<void>((resolve, reject) => {
      const timer = window.setTimeout(
        () => reject(new Error('Video loading timed out. Try a smaller H.264 MP4.')),
        18000,
      )
      video.onloadeddata = () => {
        clearTimeout(timer)
        resolve()
      }
      video.onerror = () => {
        clearTimeout(timer)
        reject(new Error('This browser can’t play the video. Try an H.264 MP4 or a supported WebM.'))
      }
      video.src = url
    })
    const duration = Math.round(video.duration * 1000)
    if (!Number.isFinite(duration) || duration < 1 || !video.videoWidth)
      throw new Error('Choose a playable video with a known duration.')
    if (srt.cues[0].start >= duration)
      throw new Error('All captions start after the video ends. Check that the files match.')
    return {
      file,
      name,
      url,
      sample,
      duration,
      size: [video.videoWidth, video.videoHeight],
      subName,
      srt,
      inspector: new Inspector(file, duration, sample ? 25 : null),
    }
  } catch (error) {
    URL.revokeObjectURL(url)
    throw error
  } finally {
    video.onloadeddata = null
    video.onerror = null
    video.removeAttribute('src')
    video.load()
  }
}

const metadataOnly = { metadataOnly: true }
const standardRates = [23.976, 24, 25, 29.97, 30, 48, 50, 59.94, 60, 90, 100, 120]

export class Inspector {
  private readonly input: Input
  private readonly tracks: Promise<[InputVideoTrack | null, InputAudioTrack | null]>
  private cached?: { from: number; to: number; result: Promise<Probe> }
  private fallback?: Promise<AudioBuffer | null>
  private closed = false
  private recentTimes: number[] = []
  get frameGrid(): Grid {
    return { pts: this.recentTimes, fps: this.fps }
  }
  private readonly source: Blob
  private readonly length: number
  fps: number | null

  constructor(blob: Blob, duration: number, fps: number | null) {
    this.source = blob
    this.length = duration
    this.fps = fps
    this.input = new Input({
      formats: [MP4, QTFF, WEBM, MATROSKA, OGG],
      source: new BlobSource(blob, { maxCacheSize: 8 * 1024 * 1024 }),
    })
    this.tracks = Promise.all([
      this.input.getPrimaryVideoTrack().catch(() => null),
      this.input.getPrimaryAudioTrack().catch(() => null),
    ])
    void this.tracks
      .then(async ([v]) => {
        if (!v || this.closed || this.fps) return
        const stats = await v.computePacketStats(120)
        const rate = stats.averagePacketRate
        if (rate >= 1 && rate <= 240)
          this.fps = standardRates.find((f) => Math.abs(f - rate) < 0.015) ?? rate
      })
      .catch(() => {})
  }

  close() {
    this.closed = true
    this.cached = this.fallback = undefined
    this.input.dispose()
  }

  prepare(cue: Cue, around = cue.start) {
    // Decode a small local window even for hour-long videos.
    const short = cue.end - cue.start <= 16000
    const from = Math.max(0, Math.floor(((short ? cue.start : around - 3000) - 850) / BIN) * BIN)
    const to = Math.min(this.length, (short ? cue.end : around + 3000) + 850)
    if (this.closed || from >= to)
      return Promise.resolve({ wave: null, grid: { pts: [], fps: this.fps } } as Probe)
    if (
      this.cached &&
      this.cached.from <= (short ? from : around - 950) &&
      this.cached.to >= (short ? to : around + 950)
    ) {
      return this.cached.result
    }
    const result = this.tracks.then(async ([v, a]) => {
      const [pts, wave] = await Promise.all([
        this.videoTimes(v, from, to).catch(() => [] as number[]),
        this.audio(a, from, to).catch(() => null),
      ])
      return { wave, grid: { pts, fps: this.fps } }
    })
    this.cached = { from, to, result }
    void result
      .then((probe) => {
        if (!this.closed && this.cached?.result === result) this.recentTimes = probe.grid.pts
      })
      .catch(() => {})
    return result
  }

  private async videoTimes(video: InputVideoTrack | null, from: number, to: number) {
    if (!video || this.closed) return []
    const sink = new EncodedPacketSink(video)
    const start = await sink.getPacket(Math.max(0, from / 1000 - 0.35), metadataOnly)
    const pts = new Set<number>()
    let n = 0
    for await (const packet of sink.packets(start ?? undefined, undefined, metadataOnly)) {
      const t = Math.round(packet.timestamp * 1000)
      if (this.closed || t > to + 500 || ++n > 4500) break
      if (t >= 0 && t <= to + 75) pts.add(t)
    }
    return Array.from(pts).sort((x, y) => x - y)
  }

  private async audio(audio: InputAudioTrack | null, from: number, to: number) {
    if (this.closed) return null
    if (audio) {
      try {
        if (await audio.canDecode()) {
          const bins = new EnergyBins(from, to)
          const sink = new AudioBufferSink(audio)
          for await (const { buffer, timestamp } of sink.buffers(
            Math.max(0, from / 1000 - 0.12),
            to / 1000,
          )) {
            if (this.closed) return null
            bins.add(buffer, timestamp)
          }
          const wave = bins.wave()
          if (wave) return wave
        }
      } catch {
        /* Web Audio can still decode some short containers. */
      }
    }
    if (this.closed || this.length > 180000 || this.source.size > 48 * 1024 * 1024) return null
    this.fallback ??= this.source
      .arrayBuffer()
      .then((bytes) => new OfflineAudioContext(1, 1, 24000).decodeAudioData(bytes))
      .catch(() => null)
    const buffer = await this.fallback
    if (!buffer || this.closed) return null
    const bins = new EnergyBins(from, to)
    bins.add(buffer, 0)
    return bins.wave()
  }
}
