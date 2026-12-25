import {
  clamp,
  cueIndex,
  planSplit,
  prettyTime,
  promptWord,
  occurrence,
  outputName,
  replaceCue,
  reviseText,
  type Wording,
  serializeSrt,
  splitText,
  type Cue,
  type Split,
  type Word,
} from './subtitles.ts'
import { emptyGrid, findOnset, moveFrames, snapToFrame, type Grid, type Wave } from './timing.ts'
import type { Project, Probe } from './media.ts'
import { samples } from './samples.ts'

export type Gesture = 'keyboard' | 'pointer' | 'tap'
export type Selection = {
  offset: number
  word: string
  ordinal: string
  punctuation: string
  setup: string
  reveal: string
}
export type Draft = {
  mark: number
  origin: 'release' | 'mark' | 'frame'
  cut: number
  suggestion: number | null
  manual: boolean
  loading: boolean
  gapFrames: number
  grid: Grid
  wave: Wave | null
  wording?: Wording
}
export type Change = {
  before: Cue[]
  after: Cue[]
  beforeIndex: number
  afterIndex: number
  plan: Split
  selection: Selection
  draft: Draft
  // Reopening recalculates the split from "before", but Undo restores the last applied result.
  previous?: { cues: Cue[]; index: number }
}
export type Session = {
  intro: 'ready' | 'watching' | null
  retry: string
  phase: 'browse' | 'armed' | 'holding' | 'review' | 'applied'
  cues: Cue[]
  index: number
  selection: Selection | null
  gesture: Gesture | null
  draft: Draft | null
  change: Change | null
  revision: { applied: Change; time: number; compare: boolean } | null
  compare: boolean
  playing: boolean
  replaying: boolean
  message: string
  exported: boolean
  saved: boolean
  muted: boolean
}

export function gapDuration(draft: Draft) {
  if (!draft.gapFrames) return 0
  const { pts, fps } = draft.grid
  // For variable-rate media each preceding presentation interval can differ.
  const anchor = pts.findLastIndex((t) => t <= draft.cut)
  if (anchor >= draft.gapFrames && draft.cut <= pts.at(-1)!) {
    return pts[anchor] - pts[anchor - draft.gapFrames]
  }
  return Math.round(draft.gapFrames * (fps ? 1000 / fps : 10))
}

export function previewPlan(cue: Cue, selection: Selection, draft: Draft) {
  return planSplit(cue, selection.offset, draft.cut, gapDuration(draft), draft.wording)
}

export function candidate(draft: Draft, probe: Probe, cue: Cue, end: number) {
  const suggestion =
    draft.origin === 'frame' ? null : findOnset(probe.wave, draft.mark, cue.start, end, probe.grid)
  const updated = { ...draft, ...probe, loading: false }
  const safe = suggestion != null && suggestion - gapDuration({ ...updated, cut: suggestion }) > cue.start
  updated.suggestion = safe ? suggestion : null
  if (!draft.manual && safe && suggestion != null) updated.cut = suggestion
  // A newly discovered frame rate must never invalidate an in-flight manual mark.
  if (updated.cut - gapDuration(updated) <= cue.start) updated.gapFrames = 0
  return updated
}

const clear = {
  intro: null,
  retry: '',
  selection: null,
  gesture: null,
  draft: null,
  change: null,
  revision: null,
  compare: false,
  message: '',
  exported: false,
  replaying: false,
}

export class Editor {
  readonly project: Project
  private session: Session
  private time: number
  private video: HTMLVideoElement | null = null
  private readers = new Set<() => void>()
  private clockReaders = new Set<() => void>()
  private frameId = 0
  private watchId = 0
  private lastPaint = 0
  // A release queues one short audition. Any intentional transport action
  // (including a modal opening, a seek or a focus change) supersedes it.
  private audition = false
  private auditionTimer = 0
  private stopAt: number | null = null
  private lastSeek = 0
  private originalLookup: ReturnType<typeof cueIndex>
  private liveLookup: ReturnType<typeof cueIndex>
  private undoItems: Change[] = []
  private redoItems: Change[] = []
  private savedCues: Cue[]
  private gestureStart = 0
  private token = 0
  private operation = 0
  private messageTimer = 0
  private preGesture = 0
  private seekProbe = 0

  constructor(project: Project, muted = false) {
    this.project = project
    const { cues } = project.srt
    this.savedCues = cues
    this.originalLookup = this.liveLookup = cueIndex(cues)
    this.time = project.sample
      ? samples[project.sample].poster
      : Math.min(cues[0].start + 50, project.duration - 1)
    this.session = {
      ...clear,
      phase: 'browse',
      intro: project.sample ? 'ready' : null,
      cues,
      index: this.liveLookup(this.time).nearest,
      playing: false,
      muted,
      saved: true,
    }
  }
  current = () => this.session
  now = () => this.time
  subscribe = (fn: () => void) => {
    this.readers.add(fn)
    return () => {
      this.readers.delete(fn)
    }
  }
  subscribeTime = (fn: () => void) => {
    this.clockReaders.add(fn)
    return () => {
      this.clockReaders.delete(fn)
    }
  }
  get cue() {
    return this.session.cues[this.session.index]
  }
  get exportName() {
    return outputName(this.project.subName)
  }
  // Use the same gate for the toolbar and the save shortcut. The practice
  // files are available separately. Don't label an untouched lesson “timed”.
  get exportBlocker() {
    const { intro, phase } = this.session
    if (intro) return 'Play or skip the sample first.'
    if (phase === 'armed') return 'Finish timing or cancel your selection before exporting.'
    if (phase === 'review' || phase === 'holding') return 'Apply or discard the preview before exporting.'
    if (this.project.sample && !this.changed) return 'Apply an edit to export a new SRT.'
    return null
  }
  get canUndo() {
    return this.undoItems.length > 0
  }
  get canRedo() {
    return this.redoItems.length > 0
  }
  get dirty() {
    return (
      this.session.phase === 'review' || (!this.session.saved && (!this.project.sample || this.changed))
    )
  }
  get changed() {
    return this.session.cues !== this.project.srt.cues
  }
  get bound() {
    return Math.min(this.cue.end, this.project.duration)
  }

  private set(patch: Partial<Session>) {
    this.session = { ...this.session, ...patch }
    if (patch.cues) {
      this.session.saved = patch.cues === this.savedCues
      this.liveLookup = cueIndex(patch.cues)
    }
    for (const fn of this.readers) fn()
  }

  notify = (message: string) => {
    clearTimeout(this.messageTimer)
    this.set({ message, exported: false })
    this.messageTimer = window.setTimeout(() => this.set({ message: '' }), 5600)
  }

  private updateTime(ms: number) {
    const next = clamp(Math.round(ms), 0, this.project.duration)
    if (this.time === next) return
    this.time = next
    if (this.session.phase === 'browse' && !this.session.compare) {
      const index = this.liveLookup(next).nearest
      if (index !== this.session.index) this.set({ index })
    }
    for (const fn of this.clockReaders) fn()
  }

  captions(ms: number): string[] {
    const { phase, compare, selection, draft } = this.session
    if (compare) return this.originalLookup(ms).active.map((c) => c.text)
    return this.liveLookup(ms)
      .active.map((c) => {
        if (c !== this.cue || !selection) return c.text
        if (phase === 'holding') return selection.setup
        if (phase === 'review' && draft) {
          const words = draft.wording ?? selection
          if (ms >= draft.cut) return words.reveal
          if (ms >= draft.cut - gapDuration(draft)) return ''
          return words.setup
        }
        return c.text
      })
      .filter(Boolean)
  }

  attach = (video: HTMLVideoElement | null) => {
    if (this.video === video) return
    if (this.video) {
      this.video.removeEventListener('loadedmetadata', this.onReady)
      this.video.removeEventListener('pause', this.onPause)
      this.video.removeEventListener('timeupdate', this.onClock)
      this.video.removeEventListener('ended', this.onEnded)
      this.video.removeEventListener('error', this.onError)
      this.video.removeEventListener('seeked', this.onSeeked)
      this.video.pause()
      this.stopClock()
      clearTimeout(this.messageTimer)
      clearTimeout(this.seekProbe)
      this.cancelAudition()
      this.operation++
      this.token++
    }
    this.video = video
    if (!video) return
    video.muted = this.session.muted
    video.addEventListener('loadedmetadata', this.onReady)
    video.addEventListener('pause', this.onPause)
    video.addEventListener('timeupdate', this.onClock)
    video.addEventListener('ended', this.onEnded)
    video.addEventListener('error', this.onError)
    video.addEventListener('seeked', this.onSeeked)
    if (video.readyState >= 1) this.onReady()
  }
  private onReady = () => {
    this.seekRaw(this.time)
    void this.project.inspector.prepare(this.cue, this.time)
  }
  private onError = () => {
    this.pause()
    if (this.session.phase === 'holding') this.cancel()
    this.notify('Playback stopped. Check the video format or reopen the file.')
  }
  private onPause = () => {
    if (!this.video?.paused) return
    this.stopClock()
    this.updateTime(this.video.currentTime * 1000)
    if (this.session.playing) this.set({ playing: false, replaying: false })
    if (this.session.phase === 'holding' && !this.video.ended)
      this.cancelHold('Playback paused. Hold again to retry.')
  }
  private onEnded = () => {
    if (!this.video?.ended) return
    if (this.session.phase === 'holding')
      this.cancelHold('That caption ended. Try again and mark a little earlier.')
    else if (this.session.intro) this.showIssue()
    else this.finish()
  }
  private cancelAudition() {
    this.audition = false
    clearTimeout(this.auditionTimer)
  }
  private finish() {
    const end = this.stopAt
    const auto = this.audition
    this.pause()
    if (end !== null) this.seekRaw(end)
    if (auto) {
      const audition = () => {
        const { draft, phase } = this.session
        if (!draft || phase !== 'review' || draft.manual || document.hidden || !this.video) return
        if (draft.loading) {
          if (performance.now() < deadline) this.auditionTimer = window.setTimeout(audition, 55)
          return
        }
        this.listen(true)
      }
      const deadline = performance.now() + 1300
      this.auditionTimer = window.setTimeout(audition, 230)
    }
  }
  private onSeeked = () => {
    if (!this.video || this.video.seeking) return
    if (this.video.paused && Math.abs(this.video.currentTime * 1000 - this.lastSeek) < 4) {
      this.updateTime(this.lastSeek)
      clearTimeout(this.seekProbe)
      if (this.session.phase !== 'review')
        this.seekProbe = window.setTimeout(() => {
          if (!this.video?.paused || this.session.phase === 'review') return
          const cue = this.cue
          if (this.time >= cue.start && this.time <= cue.end)
            void this.project.inspector.prepare(cue, this.time)
        }, 130)
    }
  }

  private stopClock() {
    cancelAnimationFrame(this.frameId)
    clearInterval(this.watchId)
  }
  private tick = () => {
    this.lastPaint = performance.now()
    this.onClock()
    if (this.video && !this.video.paused) this.frameId = requestAnimationFrame(this.tick)
  }
  private onClock = () => {
    const v = this.video
    if (!v || v.paused) return
    const ms = v.currentTime * 1000
    if (!v.seeking) {
      if (this.session.phase === 'holding' && ms >= this.bound) {
        this.cancelHold('That caption ended. Try again and mark a little earlier.')
        return
      }
      if (this.stopAt !== null && ms >= this.stopAt) {
        this.finish()
        return
      }
      this.updateTime(ms)
    }
  }

  private seekRaw(ms: number) {
    const t = clamp(Math.round(ms), 0, this.project.duration)
    this.lastSeek = t
    if (this.video && this.video.readyState >= 1) this.video.currentTime = t / 1000
    this.updateTime(t)
  }
  seek = (ms: number) => {
    if (this.session.phase === 'holding') return
    this.cancelAudition()
    if (this.session.intro) this.set({ intro: null })
    this.stopAt = null
    if (this.session.replaying) this.set({ replaying: false })
    this.seekRaw(ms)
  }
  private play = async (to: number | null = null, replaying = false) => {
    const v = this.video
    if (!v) return
    if (this.time >= this.project.duration - 5) this.seekRaw(0)
    const id = ++this.operation
    this.stopAt = to
    this.stopClock()
    this.set({ playing: true, replaying, message: '' })
    try {
      await v.play()
      if (this.operation === id && v === this.video && !v.paused) {
        // Some engines temporarily suspend animation frames during video playback.
        // Use a watchdog plus native timeupdate without accumulating wall time.
        this.watchId = window.setInterval(() => {
          if (performance.now() - this.lastPaint > 40) this.onClock()
        }, 24)
        this.tick()
      }
    } catch {
      if (this.operation !== id) return
      this.pause()
      if (this.session.phase === 'holding') this.cancel()
      this.notify('The video couldn’t start. Check the format and try Play.')
    }
  }
  pause = () => {
    this.cancelAudition()
    this.operation++
    this.stopAt = null
    this.stopClock()
    this.video?.pause()
    if (this.session.playing || this.session.replaying) this.set({ playing: false, replaying: false })
  }
  toggle = () => {
    if (this.session.phase === 'holding') {
      this.cancel()
      return
    }
    if (this.session.playing) this.pause()
    else {
      if (this.session.intro === 'ready') {
        this.set({ intro: 'watching' })
        this.seekRaw(0)
      }
      void this.play()
    }
  }
  showIssue = () => {
    const { sample } = this.project
    if (!sample || this.changed) return
    this.browse(0, false)
    this.seekRaw(samples[sample].still)
  }
  watchOriginal = () => {
    if (!this.project.sample || this.changed) return
    this.browse(0, false)
    this.set({ intro: 'watching' })
    this.seekRaw(0)
    void this.play()
  }
  playCaption = () => {
    if (this.session.playing) {
      this.pause()
      return
    }
    const cue = this.cue
    if (cue.start >= this.project.duration) {
      this.notify('This caption starts beyond the end of the video.')
      return
    }
    this.seekRaw(cue.start)
    void this.play(Math.min(this.project.duration, cue.end - 1))
  }
  mute = () => {
    if (!this.video) return
    const muted = !this.session.muted
    this.video.muted = muted
    this.set({ muted })
  }
  browse = (index: number, jump = true) => {
    this.token++
    this.pause()
    const i = clamp(index, 0, this.session.cues.length - 1)
    this.set({ ...clear, phase: 'browse', index: i })
    if (jump) {
      const cue = this.session.cues[i]
      this.seekRaw(Math.min(cue.start, this.project.duration))
      // Several cues can legitimately share one start. Honor the exact row picked.
      if (this.session.index !== i) this.set({ index: i })
      if (cue.start >= this.project.duration)
        this.notify('This caption starts beyond the video. Its text and timing will still export.')
    }
  }
  select = (index: number, word: Word) => {
    const cue = this.session.cues[index]
    if (!cue || this.session.phase === 'holding') return
    if (cue.start >= this.project.duration - 1) {
      this.notify('This caption starts beyond the video. Check the SRT timings.')
      return
    }
    try {
      const [setup, reveal] = splitText(cue.text, word.from)
      this.pause()
      this.token++
      this.set({
        ...clear,
        phase: 'armed',
        index,
        selection: {
          offset: word.from,
          word: promptWord(word.text),
          ordinal: occurrence(cue.text, word.from),
          punctuation: word.text.match(/[!！]$/u)?.[0] ?? '',
          setup,
          reveal,
        },
      })
      if (this.time < cue.start || this.time >= this.bound) this.seekRaw(cue.start)
      void this.project.inspector.prepare(cue, this.time)
    } catch (err) {
      this.notify((err as Error).message)
    }
  }
  begin = (gesture: Gesture) => {
    if (this.session.phase !== 'armed' || !this.video) return
    this.pause()
    this.preGesture = this.time
    this.gestureStart = performance.now()
    this.set({ phase: 'holding', gesture, compare: false, message: '', retry: '' })
    this.seekRaw(this.cue.start - 400)
    void this.play()
  }
  private cancelHold(reason: string) {
    if (this.session.phase !== 'holding') return
    this.pause()
    this.set({ phase: 'armed', gesture: null, retry: reason })
    this.seekRaw(this.preGesture)
  }
  release = (gesture: Gesture) => {
    if (this.session.phase !== 'holding' || this.session.gesture !== gesture || !this.video) return
    const mark = Math.round(this.video.currentTime * 1000)
    if (
      performance.now() - this.gestureStart < 100 ||
      this.video.seeking ||
      mark <= this.cue.start ||
      mark >= this.bound
    ) {
      const { word: full, ordinal } = this.session.selection!
      const word = Array.from(full).length > 18 ? Array.from(full).slice(0, 16).join('') + '…' : full
      const when = ordinal ? 'on the ' + ordinal + ' “' + word + '”' : 'when you hear “' + word + '”'
      this.cancelHold(
        gesture === 'tap'
          ? 'Start again. Mark ' + when + '.'
          : 'Hold until ' + (ordinal ? 'the ' + ordinal + ' ' : '') + '“' + word + '”.',
      )
      return
    }
    this.review(mark, gesture === 'tap' ? 'mark' : 'release')
  }
  useSampleFrame = () => {
    if (!this.project.sample || this.changed || this.session.phase !== 'armed') return
    this.seek(samples[this.project.sample].reference)
    this.useFrame()
  }
  useFrame = () => {
    if (this.session.phase !== 'armed') return
    this.pause()
    const mark = this.time
    if (mark <= this.cue.start || mark >= this.bound) {
      this.notify('Pause inside the caption, after its start and before its end.')
      return
    }
    this.review(mark, 'frame')
  }
  private review(mark: number, origin: Draft['origin']) {
    const id = ++this.token
    const cue = this.cue,
      end = this.bound
    const gapFrames =
      this.project.sample === 'Race' && this.session.selection?.setup && mark - cue.start > 80 ? 2 : 0
    const draft: Draft = {
      mark,
      cut: mark,
      origin,
      suggestion: null,
      loading: true,
      manual: false,
      gapFrames,
      wave: null,
      grid: { ...emptyGrid(), fps: this.project.inspector.fps },
    }
    this.set({ phase: 'review', gesture: null, draft, message: '', retry: '' })
    if (origin !== 'frame') {
      this.audition = true
      // Preserve the whole reply when it ends shortly after the mark.
      this.stopAt = end - mark <= 1650 ? end - 1 : mark + 560
      this.onClock()
    }
    this.analyze(id, cue, draft, end)
  }
  private analyze(id: number, cue: Cue, draft: Draft, end: number) {
    const resolve = (probe: Probe) => {
      if (id !== this.token || !this.session.draft) return
      const updated = candidate(this.session.draft, probe, cue, end)
      const lostGap = updated.gapFrames !== this.session.draft.gapFrames
      this.set({ draft: updated })
      if (lostGap) this.notify('This gap would erase the setup. The preview now has no gap.')
    }
    void this.project.inspector
      .prepare(cue, draft.mark)
      .then(resolve, () => resolve({ wave: null, grid: draft.grid }))
  }
  reopen = () => {
    const { change, phase, compare } = this.session
    if (phase !== 'applied' || !change) return
    this.pause()
    const id = ++this.token
    const revision = { applied: change, time: this.time, compare }
    // Remember the input as well as the cut. A late analysis may draw the wave,
    // but it must not change a timing that the editor already approved.
    const draft = change.draft.loading ? { ...change.draft, manual: true } : change.draft
    this.set({
      ...clear,
      phase: 'review',
      revision,
      draft,
      selection: change.selection,
      cues: change.before,
      index: change.beforeIndex,
    })
    this.seekRaw(draft.cut)
    if (draft.loading) this.analyze(id, this.cue, draft, this.bound)
  }
  cancel = () => {
    if (this.session.phase === 'holding') {
      this.cancelHold('')
      return
    }
    this.pause()
    this.token++
    const revision = this.session.revision
    if (revision) {
      const change = revision.applied
      this.set({
        ...clear,
        phase: 'applied',
        change,
        compare: revision.compare,
        cues: change.after,
        index: change.afterIndex,
      })
      this.seekRaw(revision.time)
    } else if (this.session.phase === 'review') {
      this.set({ phase: 'armed', draft: null, message: '', compare: false })
    } else this.set({ ...clear, phase: 'browse', index: this.liveLookup(this.time).nearest })
  }
  replay = () => {
    const d = this.session.draft
    if (!d) return
    if (this.session.replaying) {
      this.pause()
      return
    }
    this.listen(false)
  }
  private listen(automatic: boolean) {
    const d = this.session.draft
    if (!d) return
    this.pause()
    this.set({ compare: false })
    this.seekRaw(Math.max(0, d.cut - 1200))
    const to = Math.min(this.project.duration, this.cue.end - 1, automatic ? d.cut + 1800 : Infinity)
    void this.play(to, true)
  }
  adjust = (ms: number, snap = true) => {
    const d = this.session.draft
    if (!d || !Number.isFinite(ms)) return
    this.pause()
    const cut = snap ? snapToFrame(ms, d.grid) : Math.round(ms)
    if (cut <= this.cue.start + gapDuration({ ...d, cut }) || cut >= this.bound) {
      this.notify('Keep the cut inside the caption. Reduce the gap if you need more room.')
      return
    }
    this.set({ draft: { ...d, cut, manual: true }, message: '', compare: false })
    this.seekRaw(cut)
  }
  setGap = (gapFrames: number) => {
    const d = this.session.draft
    if (!d || ![0, 1, 2, 3].includes(gapFrames)) return
    this.pause()
    const draft = { ...d, gapFrames }
    if (draft.cut - gapDuration(draft) <= this.cue.start) {
      this.notify('Move the cut later before adding a gap.')
      return
    }
    this.set({ draft, message: '' })
  }
  step = (delta: number) => {
    const { draft, phase } = this.session
    if (phase === 'holding') return
    if (this.session.intro) this.set({ intro: null })
    if (draft) this.adjust(moveFrames(draft.cut, delta, draft.grid), false)
    else {
      this.pause()
      this.seekRaw(moveFrames(this.time, delta, this.project.inspector.frameGrid))
    }
  }
  revise = (proposed: Wording) => {
    const { draft, selection } = this.session
    if (!draft || !selection) return
    const text = reviseText(selection, proposed)
    const changed = text.setup !== selection.setup || text.reveal !== selection.reveal
    this.set({ draft: { ...draft, wording: changed ? text : undefined }, message: '' })
  }
  apply = () => {
    const { draft, selection, cues, index, revision } = this.session
    if (!draft || !selection || this.session.phase !== 'review') return
    try {
      const plan = previewPlan(this.cue, selection, draft)
      const prior = revision?.applied
      if (
        prior &&
        prior.plan.second.start === plan.second.start &&
        prior.plan.first?.end === plan.first?.end &&
        prior.plan.first?.text === plan.first?.text &&
        prior.plan.second.text === plan.second.text
      ) {
        this.cancel()
        return
      }
      const result = replaceCue(cues, this.cue.id, plan)
      this.pause()
      this.token++
      const change = {
        before: cues,
        after: result.cues,
        selection,
        draft,
        previous: prior ? { cues: prior.after, index: prior.afterIndex } : undefined,
        plan,
        beforeIndex: index,
        afterIndex: result.index,
      }
      this.undoItems.push(change)
      if (this.undoItems.length > 100) this.undoItems.shift()
      this.redoItems = []
      this.set({ ...clear, phase: 'applied', change, cues: result.cues, index: result.index })
      // Show a frame where switching Original / Edited actually changes the subtitle.
      const setup = plan.first
      const start = cues[index].start,
        end = setup?.end ?? plan.second.start
      const still = this.project.sample ? samples[this.project.sample].still : -1
      if (!prior) this.seekRaw(still >= start && still < end ? still : Math.floor((start + end) / 2))
    } catch (error) {
      this.notify((error as Error).message)
    }
  }
  undo = () => {
    if (
      this.session.phase === 'review' ||
      this.session.phase === 'holding' ||
      this.session.phase === 'armed'
    ) {
      this.cancel()
      return
    }
    const action = this.undoItems.pop()
    if (!action) return
    this.pause()
    this.redoItems.push(action)
    const prior = this.undoItems.at(-1)
    if (prior && prior.after === action.previous?.cues) {
      this.set({ ...clear, phase: 'applied', change: prior, cues: prior.after, index: prior.afterIndex })
    } else {
      this.set({
        ...clear,
        phase: 'browse',
        cues: action.previous?.cues ?? action.before,
        index: action.previous?.index ?? action.beforeIndex,
      })
    }
    this.notify('Edit undone.')
  }
  redo = () => {
    if (this.session.phase === 'review' || this.session.phase === 'holding') return
    const change = this.redoItems.pop()
    if (!change) return
    this.pause()
    this.undoItems.push(change)
    this.set({ ...clear, phase: 'applied', change, cues: change.after, index: change.afterIndex })
  }
  compare = (before: boolean) => {
    if (!this.changed || (this.session.phase !== 'applied' && this.session.phase !== 'browse')) return
    this.set({ compare: before })
  }
  playEdit = () => {
    const change = this.session.change
    if (!change) return
    if (this.session.playing) {
      this.pause()
      return
    }
    const c = change.before[change.beforeIndex]
    this.seekRaw(c.start - 400)
    void this.play(Math.min(this.project.duration, c.end + 160))
  }
  exportSrt = () => {
    if (this.exportBlocker) {
      this.notify(this.exportBlocker)
      return
    }
    const { cues } = this.session
    const blob = new Blob([serializeSrt({ ...this.project.srt, cues })], {
      type: 'application/x-subrip;charset=utf-8',
    })
    const href = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = href
    link.download = this.exportName
    document.body.append(link)
    link.click()
    link.remove()
    setTimeout(() => URL.revokeObjectURL(href), 30000)
    this.savedCues = cues
    // Keep all three filenames visible, even with long localized names.
    clearTimeout(this.messageTimer)
    this.set({ saved: true, exported: true, message: '' })
    this.messageTimer = window.setTimeout(() => this.set({ exported: false }), 6200)
  }
}

export const rangeText = (cue: Cue) => {
  const exact = !!(cue.start % 10 || cue.end % 10)
  return prettyTime(cue.start, exact) + ' – ' + prettyTime(cue.end, exact) + ' s'
}
