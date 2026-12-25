import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { exercise } from '../src/samples.ts'
import {
  cueIndex,
  occurrence,
  outputName,
  parseSrt,
  planSplit,
  replaceCue,
  serializeSrt,
  wordsOf,
} from '../src/subtitles.ts'

test('Mars • wait for the second Touchdown, preserve cheering and laughter', () => {
  const src = parseSrt(readFileSync('public/samples/Mars.srt', 'utf8'))
  const original = src.cues[0]
  const lesson = exercise('Mars', original)!
  assert.equal(lesson.reference, 5200)
  assert.equal(lesson.reference - original.start, 4480)
  assert.equal(lesson.target.text, 'Touchdown')
  assert.equal(occurrence(original.text, lesson.target.from), 'second')
  assert.equal(exercise('Mars', src.cues[1]), null)
  assert.equal(exercise(undefined, original), null)
  const split = planSplit(original, lesson.target.from, lesson.reference)
  const { cues } = replaceCue(src.cues, original.id, split)
  const out = serializeSrt({ ...src, cues })
  assert.equal(out, readFileSync('examples/Mars.timed.srt', 'utf8'))
  const at = cueIndex(parseSrt(out).cues)
  assert.equal(at(5199).active[0].text, '17 meters. Standing by for touchdown.')
  assert.equal(at(5200).active[0].text, 'Touchdown confirmed!')
  assert.equal(at(6760).active[0].text, src.cues[1].text)
  assert.deepEqual(cues.slice(2), src.cues.slice(1))
})
test('The prompt counts repetitions within the current cue, ignoring case, punctuation and style', () => {
  const line = '<i>Wait.</i> WAIT!\nWait for me.'
  assert.deepEqual(
    wordsOf(line).map((w) => occurrence(line, w.from)),
    ['first', 'second', 'third', '', ''],
  )
  const repeat = Array(23).fill('no').join(' ')
  const positions = wordsOf(repeat)
  const ordinal = (n: number) => occurrence(repeat, positions[n - 1].from)
  assert.deepEqual([6, 11, 12, 13, 21, 22, 23].map(ordinal), [
    '6th',
    '11th',
    '12th',
    '13th',
    '21st',
    '22nd',
    '23rd',
  ])
})
test('Output filename keeps a distinct suffix and safe Unicode stem', () => {
  assert.equal(outputName('qualifiers.it.SRT'), 'qualifiers.it.timed.srt')
  assert.equal(outputName('.srt'), 'Captions.timed.srt')
  assert.equal(outputName('dir/round:1.srt'), 'dir_round_1.timed.srt')
  const family = '👩‍👩‍👦'
  const out = outputName(family.repeat(60) + '.srt')
  assert.ok(Buffer.byteLength(out) < 240)
  assert.ok(out.endsWith(family + '.timed.srt'))
})
