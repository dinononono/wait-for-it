/**
 * SRT is stored as integer milliseconds. No HTML is ever inserted into the page.
 * Preserve line breaks, known inline formatting and optional position metadata.
 */
export type Cue = Readonly<{
  id: string
  start: number
  end: number
  text: string
  extra: string
}>
export type SubtitleFile = { cues: Cue[]; eol: string; bom: boolean }
export type Word = { from: number; text: string; before: string }

export const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n))

export function srtTime(value: number) {
  const t = Math.max(0, Math.round(value))
  return (
    [Math.floor(t / 3600000), Math.floor(t / 60000) % 60, Math.floor(t / 1000) % 60]
      .map((v) => String(v).padStart(2, '0'))
      .join(':') +
    ',' +
    String(t % 1000).padStart(3, '0')
  )
}

export function prettyTime(value: number, exact = false) {
  const time = srtTime(exact ? value : Math.round(value / 10) * 10).replace(',', '.')
  const short = time.startsWith('00:00:')
    ? time.slice(6).replace(/^0/, '')
    : time.startsWith('00:')
      ? time.slice(3)
      : time
  return short.slice(0, exact ? undefined : -1)
}

export function readTime(raw: string) {
  const match = /^(\d{1,4}):([0-5]\d):([0-5]\d)[,.](\d{1,3})$/.exec(raw)
  if (!match) throw new Error('Expected a time like 00:01:23,456.')
  return (
    ((Number(match[1]) * 60 + Number(match[2])) * 60 + Number(match[3])) * 1000 +
    Number(match[4].padEnd(3, '0'))
  )
}

export function parseSrt(input: string): SubtitleFile {
  const bom = input.charCodeAt(0) === 0xfeff
  const eol = input.includes('\r\n') ? '\r\n' : '\n'
  const source = input
    .replace(/^\uFEFF/, '')
    .replace(/\r\n?/g, '\n')
    .replace(/^(?:[ \t]*\n)+/, '')
    .replace(/\n[ \t\n]*$/, '')
  if (!source.trim()) throw new Error('This SRT is empty. Choose a file with timed captions.')
  if (source.includes('\0')) throw new Error('Save the SRT as UTF-8, then try again.')
  const blocks = source.split(/\n(?:[ \t]*\n)+/)
  const cues = blocks.map((block, index) => {
    const lines = block.split('\n')
    if (/^\s*\d+\s*$/.test(lines[0])) lines.shift()
    const header = lines.shift() ?? ''
    const number = index + 1
    const timing = /^\s*(\S+)\s*-->\s*([0-9:.,]+)([ \t].*)?$/.exec(header)
    if (!timing) throw new Error('Caption ' + number + ' needs a start and end time separated by -->.')
    let start, end
    try {
      start = readTime(timing[1])
      end = readTime(timing[2])
    } catch {
      throw new Error('Check the time in caption ' + number + '. Use 00:01:23,456.')
    }
    if (end <= start) throw new Error('Caption ' + number + ' must end after it starts.')
    if (lines.some((l) => /^\s*\d+:\d\d:\d\d[,.]\d+\s*-->/.test(l))) {
      throw new Error('Add a blank line between caption ' + number + ' and the next caption.')
    }
    const text = lines.join('\n')
    if (!plainText(text).trim()) throw new Error('Caption ' + number + ' has no text.')
    return { id: 'c' + number, start, end, text, extra: timing[3] ?? '' }
  })
  for (let i = 1; i < cues.length; i++) {
    if (cues[i].start < cues[i - 1].start) {
      throw new Error('Caption ' + (i + 1) + ' is out of order. Sort the SRT by start time and try again.')
    }
  }
  return { cues, eol, bom }
}

export const MAX_SRT_BYTES = 16 * 1024 * 1024
export const srtSizeIssue = (size: number) =>
  size > MAX_SRT_BYTES ? 'This SRT exceeds 16 MiB. Choose a smaller subtitle file.' : ''

export async function readSrtFile(file: File) {
  const issue = srtSizeIssue(file.size)
  if (issue) throw new Error(issue)
  let value: string
  try {
    value = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(await file.arrayBuffer())
  } catch {
    throw new Error('This file isn’t UTF-8. Save the SRT as UTF-8 and try again.')
  }
  return parseSrt(value)
}

export function serializeSrt({ cues, eol, bom }: SubtitleFile) {
  return (
    (bom ? '\uFEFF' : '') +
    cues
      .map(({ start, end, text, extra }, i) =>
        [
          String(i + 1),
          srtTime(start) + ' --> ' + srtTime(end) + extra,
          text.replaceAll('\n', eol),
          '',
        ].join(eol),
      )
      .join(eol)
  )
}

const style = /<(\/?)(i|b|u|s|font)(?:[ \t][^<>\n]*)?>/gi

export function plainText(text: string) {
  return text.replace(style, '')
}

// An interval of visible text including only the tags that actually span it.
export function sliceStyled(source: string, from: number, to: number) {
  const tags: { name: string; raw: string; written: boolean }[] = []
  let result = '',
    visible = 0,
    offset = 0
  function consume(text: string) {
    const piece = text.slice(Math.max(from - visible, 0), Math.max(to - visible, 0))
    if (piece) {
      for (const tag of tags) {
        if (!tag.written) result += tag.raw
        tag.written = true
      }
      result += piece
    }
    visible += text.length
  }
  for (const match of source.matchAll(style)) {
    const name = match[2].toLowerCase()
    consume(source.slice(offset, match.index))
    if (match[1]) {
      const tag = tags.pop()
      if (tag?.name !== name)
        throw new Error('Fix mismatched formatting tags in this caption before splitting.')
      if (tag.written) result += match[0]
    } else {
      tags.push({ name, raw: match[0], written: false })
    }
    offset = match.index + match[0].length
  }
  consume(source.slice(offset))
  if (tags.length) throw new Error('Close the formatting tags in this caption before splitting.')
  return result
}

const eastAsian =
  /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}\p{Script=Khmer}\p{Script=Lao}\p{Script=Myanmar}]/u
const graphemes =
  typeof Intl.Segmenter === 'function' ? new Intl.Segmenter(undefined, { granularity: 'grapheme' }) : null
const segments =
  typeof Intl.Segmenter === 'function' ? new Intl.Segmenter(undefined, { granularity: 'word' }) : null

/** Preserve punctuation, emoji and the exact spacing of the source, even across lines. */
export function wordsOf(source: string): Word[] {
  const text = plainText(source)
  const words: Word[] = []
  let last = 0
  for (const chunk of text.matchAll(/\S+/gu)) {
    const before = text.slice(last, chunk.index)
    const value = chunk[0]
    const parts: { from: number; text: string }[] = []
    if (eastAsian.test(value) && segments) {
      let prefix = ''
      for (const { index, segment, isWordLike } of segments.segment(value)) {
        if (isWordLike || /\p{Extended_Pictographic}/u.test(segment)) {
          parts.push({ from: index - prefix.length, text: prefix + segment })
          prefix = ''
        } else if (!parts.length || /[（「【“‘『《]/u.test(segment)) {
          prefix += segment
        } else parts[parts.length - 1].text += segment
      }
      if (parts.length) parts[parts.length - 1].text += prefix
    } else {
      // “Wait…BLUE!” is one non-space run, but the reveal must still be selectable.
      // Avoid splitting contractions, hyphenated words, decimals and leading punctuation.
      let start = 0
      for (const boundary of value.matchAll(
        /(?:\.{3,}|[!?…—]+)(?=["'“‘(]*[\p{L}\p{N}\p{Extended_Pictographic}])/gu,
      )) {
        const end = boundary.index + boundary[0].length
        if (!/[\p{L}\p{N}\p{Extended_Pictographic}]/u.test(value.slice(start, boundary.index))) continue
        parts.push({ from: start, text: value.slice(start, end) })
        start = end
      }
      if (start) parts.push({ from: start, text: value.slice(start) })
    }
    if (!parts.length) parts.push({ from: 0, text: value })
    parts.forEach((part, i) =>
      words.push({ from: chunk.index + part.from, text: part.text, before: i ? '' : before }),
    )
    last = chunk.index + value.length
  }
  return words
}

export function promptWord(word: string) {
  const trimmed = word.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '') || word
  return /^[A-Z]{4,}$/.test(trimmed) ? trimmed[0] + trimmed.slice(1).toLowerCase() : trimmed
}

export function splitText(text: string, offset: number) {
  const visible = plainText(text)
  const leftEnd = visible.slice(0, offset).trimEnd().length
  const rightStart = visible.length - visible.slice(offset).trimStart().length
  if (rightStart >= visible.length || offset < 0) throw new Error('Choose a word to delay.')
  if (!leftEnd) return ['', text] as const
  return [sliceStyled(text, 0, leftEnd), sliceStyled(text, rightStart, visible.length)] as const
}

export function reading(text: string, ms: number) {
  const s = plainText(text).trim().replace(/\s+/g, ' ')
  const count = graphemes ? Array.from(graphemes.segment(s)).length : Array.from(s).length
  const cps = ms > 0 ? (count * 1000) / ms : Infinity
  return { ms, cps, count, fast: ms < 700 || cps > 20 }
}

export type Wording = { setup: string; reveal: string }

/** Check user revisions before they can become an SRT block. Keep untouched text byte-for-byte. */
export function reviseText(original: Wording, proposed: Wording) {
  function check(raw: string, previous: string) {
    if (previous === raw) return previous
    const text = raw.replace(/\r\n?/g, '\n').trim()
    if (!plainText(text).trim()) throw new Error('Keep at least one word or symbol in each caption.')
    if (/\n[ \t]*\n|\0/.test(text)) throw new Error('Use a single line break between lines.')
    if (/^\s*\d+:\d\d:\d\d[,.]\d+\s*-->/m.test(text))
      throw new Error('Remove the timecode from the caption text.')
    sliceStyled(text, 0, plainText(text).length)
    return text
  }
  return {
    setup: original.setup ? check(proposed.setup, original.setup) : '',
    reveal: check(proposed.reveal, original.reveal),
  }
}

export function planSplit(cue: Cue, offset: number, time: number, gap = 0, wording?: Wording) {
  const [left, right] = wording ? [wording.setup, wording.reveal] : splitText(cue.text, offset)
  const cut = Math.round(time)
  if (!Number.isFinite(cut) || cut <= cue.start || cut >= cue.end) {
    throw new Error('Choose a point inside the caption, after its start and before its end.')
  }
  const previousEnd = cut - Math.max(0, Math.round(gap))
  if (left && previousEnd <= cue.start) throw new Error('Move the cut later or reduce the gap.')
  const first: Cue | undefined = left ? { ...cue, end: previousEnd, text: left } : undefined
  const second: Cue = { ...cue, id: left ? cue.id + 'b' : cue.id, start: cut, text: right }
  return {
    first,
    second,
    delay: cut - cue.start,
    setup: first && reading(first.text, first.end - first.start),
    reveal: reading(second.text, second.end - second.start),
  }
}
export type Split = ReturnType<typeof planSplit>

export function replaceCue(cues: Cue[], id: string, result: Split) {
  const index = cues.findIndex((c) => c.id === id)
  if (index < 0) throw new Error('Select a caption to edit.')
  let newId = result.second.id
  const ids = new Set(cues.filter((c) => c.id !== id).map((c) => c.id))
  while (ids.has(newId)) newId += 'b'
  const updated = [...cues]
  updated.splice(index, 1, ...(result.first ? [result.first] : []), { ...result.second, id: newId })
  updated.sort((a, b) => a.start - b.start)
  return { cues: updated, index: updated.findIndex((c) => c.id === newId), id: newId }
}

/** End-exclusive lookup, including intentional overlapping subtitles. */
export function cueIndex(cues: Cue[]) {
  const ends: number[] = []
  let max = 0
  for (const c of cues) ends.push((max = Math.max(max, c.end)))
  return (ms: number) => {
    let lo = 0,
      hi = cues.length
    while (lo < hi) {
      const mid = (lo + hi) >>> 1
      if (cues[mid].start <= ms) lo = mid + 1
      else hi = mid
    }
    const active: Cue[] = []
    for (let i = lo - 1; i >= 0 && ends[i] > ms; i--) {
      if (cues[i].end > ms) active.unshift(cues[i])
    }
    return { active, nearest: Math.max(0, lo - 1) }
  }
}

/** Time entry accepts decimal seconds, m:ss.sss or the usual SRT clock. */
export function parsePosition(input: string): number | null {
  const v = input.trim().replace(/\s*s$/i, '').replace(',', '.')
  if (!/^\d+(?::\d{1,2}){0,2}(?:\.\d{1,3})?$/.test(v)) return null
  const parts = v.split(':').map(Number)
  if (parts.slice(1).some((n) => n >= 60)) return null
  const total = parts.reduce((a, n) => a * 60 + n, 0)
  const value = Math.round(total * 1000)
  return Number.isSafeInteger(value) ? value : null
}

// The cue can use the same word twice. Disambiguate by position in the text,
// without pretending we can identify which sound on the track was spoken.
export function occurrence(text: string, offset: number) {
  const labels = wordsOf(text).map((w) => ({
    at: w.from,
    key: promptWord(w.text).normalize('NFC').toLowerCase(),
  }))
  const key = labels.find((w) => w.at === offset)?.key
  if (!key) return ''
  const matches = labels.filter((w) => w.key === key)
  if (matches.length < 2) return ''
  const number = matches.findIndex((w) => w.at === offset) + 1
  if (number <= 5) return ['', 'first', 'second', 'third', 'fourth', 'fifth'][number]
  const ending = number % 100
  return number + (ending >= 11 && ending <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][number % 10] || 'th')
}

export function outputName(input: string) {
  // Leave room for browser-added duplicate suffixes on 255-byte file systems.
  const stem =
    input
      .replace(/\.srt$/i, '')
      .replace(/[\u0000-\u001f/\\:*?"<>|]/gu, '_')
      .trim() || 'Captions'
  const encoder = new TextEncoder()
  let available = 220,
    name = ''
  const units = graphemes ? graphemes.segment(stem) : Array.from(stem, (segment) => ({ segment }))
  for (const { segment } of units) {
    available -= encoder.encode(segment).length
    if (available < 0) break
    name += segment
  }
  return (name || 'Captions') + '.timed.srt'
}
