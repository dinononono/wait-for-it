import { plainText, wordsOf, type Cue } from './subtitles.ts'

// Editorial hints for the bundled lessons only. These times are never passed to
// the detector. A video opened through the file picker always starts unassisted.
export const samples = {
  Race: {
    label: 'Race',
    context: 'Photo finish',
    question: ['Who wins', 'the race?'],
    instruction: 'Watch the subtitles, then the finish line.',
    answer: 'BLUE!',
    poster: 640,
    still: 2000,
    reference: 3200,
  },
  Mars: {
    label: 'Mars landing',
    context: 'InSight mission control, 2018',
    question: ['Did it land', 'on Mars?'],
    instruction: 'Watch the subtitles, then the room.',
    answer: 'Touchdown confirmed!',
    poster: 480,
    still: 4120,
    reference: 5200,
  },
} as const
export type Sample = keyof typeof samples
export const choices = Object.keys(samples) as Sample[]

export function exercise(sample: Sample | undefined, cue: Cue) {
  if (!sample) return null
  const info = samples[sample]
  const text = plainText(cue.text)
  const offset = text.length - info.answer.length
  if (!text.endsWith(info.answer)) return null
  const target = wordsOf(cue.text).find((w) => w.from === offset)
  if (!target) return null
  return { ...info, target }
}
