import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  cueIndex,
  parseSrt,
  planSplit,
  plainText,
  prettyTime,
  readTime,
  readSrtFile,
  MAX_SRT_BYTES,
  srtSizeIssue,
  reading,
  replaceCue,
  reviseText,
  serializeSrt,
  splitText,
  srtTime,
  wordsOf,
} from '../src/subtitles.ts'

const sample = parseSrt(readFileSync('public/samples/Race.srt', 'utf8'))
const cue = sample.cues[0]
const offset = wordsOf(cue.text).at(-1)!.from
test('Race • exact reveal, no premature answer, two frame gap and round trip', () => {
  const plan = planSplit(cue, offset, 3200, 80)
  const { cues } = replaceCue(sample.cues, cue.id, plan)
  const exported = serializeSrt({ ...sample, cues })
  assert.equal(plan.delay, 2400)
  assert.equal(cue.text, 'And the winner is… BLUE!')
  assert.equal(
    exported,
    '1\n00:00:00,800 --> 00:00:03,120\nAnd the winner is…\n\n2\n00:00:03,200 --> 00:00:04,800\nBLUE!\n',
  )
  const at = cueIndex(parseSrt(exported).cues)
  assert.equal(at(2000).active[0].text, 'And the winner is…')
  assert.equal(at(3120).active.length, 0)
  assert.equal(at(3160).active.length, 0)
  assert.equal(at(3200).active[0].text, 'BLUE!')
  assert.equal(at(4800).active.length, 0)
})
test('reject out-of-range marks and zero-length setups', () => {
  for (const t of [0, 799, 800, 4800, 4801, NaN, Infinity]) assert.throws(() => planSplit(cue, offset, t))
  assert.throws(() => planSplit(cue, offset, 880, 80))
  assert.throws(() => planSplit(cue, 999, 1200))
  assert.equal(planSplit(cue, offset, 4600).reveal.fast, true)
  assert.equal(planSplit(cue, offset, 4600).second.start, 4600)
})
test('UTF-8, BOM, CRLF, metadata and untouched multiline content survive', () => {
  const text =
    '\uFEFF7\r\n00:00:00,000 --> 00:00:01,999 X1:500 X2:100\r\n<i>Hi</i>  José\r\n行 2\r\n\r\n9\r\n00:00:02,001 --> 00:00:07,303\r\nA <b>real</b>\r\nquestion?\r\n'
  const srt = parseSrt(text)
  assert.deepEqual(
    srt.cues.map((c) => [c.start, c.end]),
    [
      [0, 1999],
      [2001, 7303],
    ],
  )
  assert.equal(srt.bom, true)
  assert.equal(srt.eol, '\r\n')
  const cues = replaceCue(srt.cues, 'c2', planSplit(srt.cues[1], 7, 5205)).cues
  assert.deepEqual(parseSrt(serializeSrt({ ...srt, cues })).cues[0], srt.cues[0])
  assert.equal(cues[1].text, 'A <b>real</b>')
  assert.equal(cues[2].text, 'question?')
})
test('split nested styling without stray tags or changing end punctuation', () => {
  const text = '<i>One <b>two three</b></i>!'
  assert.deepEqual(splitText(text, 8), ['<i>One <b>two</b></i>', '<i><b>three</b></i>!'])
  assert.deepEqual(splitText('A <font color="red">blue</font> day', 2), [
    'A',
    '<font color="red">blue</font> day',
  ])
  assert.throws(() => splitText('<i>Oh no', 3))
  assert.equal(plainText('<img src=x> safe'), '<img src=x> safe')
})
test('selection keeps punctuation, combining characters, phrases and CJK boundaries', () => {
  const text = 'Didn’t you say…\nTwenty percent off a résumé-writing course?'
  const words = wordsOf(text)
  assert.equal(words.map((w) => w.before + w.text).join(''), text)
  assert.deepEqual(splitText(text, words[3].from), [
    'Didn’t you say…',
    'Twenty percent off a résumé-writing course?',
  ])
  assert.equal(wordsOf('🎉 And the winner is…')[0].text, '🎉')
  const cn = '获胜者是蓝色！'
  const parts = wordsOf(cn)
  assert.ok(parts.length > 1)
  assert.equal(parts.map((w) => w.text).join(''), cn)
  assert.equal(reading('a\u0301👨‍👩‍👧‍👦', 1000).count, 2)
})
test('a reveal can directly follow a pause without a space', () => {
  const source = '<i>Wait…“BLUE!”</i>'
  const parts = wordsOf(source)
  assert.deepEqual(
    parts.map((p) => p.text),
    ['Wait…', '“BLUE!”'],
  )
  assert.deepEqual(splitText(source, parts[1].from), ['<i>Wait…</i>', '<i>“BLUE!”</i>'])
  for (const word of ['You...me?', 'Here—now!', 'Wait!?Voilà!', 'Who?👩🏽‍🎤']) {
    const words = wordsOf(word)
    assert.equal(words.length, 2)
    assert.equal(words.map((w) => w.before + w.text).join(''), word)
  }
  for (const word of ['—Hello!', '…me', 'résumé-writing', 'don’t', '3.14', 'a.b.c.']) {
    assert.equal(wordsOf(word).length, 1)
  }
})
test('whole caption delay makes no empty row', () => {
  const plan = planSplit(cue, 0, 2600)
  assert.equal(plan.first, undefined)
  assert.equal(plan.second.text, cue.text)
  assert.equal(plan.second.end, cue.end)
  assert.equal(replaceCue([cue], cue.id, plan).cues.length, 1)
})
test('overlapping rows remain ordered and visible, repeated splits have unique ids', () => {
  const cues = [cue, { ...cue, id: 'c2', start: 1000, end: 2400, text: 'Meanwhile' }]
  const res = replaceCue(cues, cue.id, planSplit(cue, offset, 3200))
  assert.deepEqual(
    res.cues.map((c) => c.start),
    [800, 1000, 3200],
  )
  const r2 = replaceCue(res.cues, cue.id, planSplit(res.cues[0], 4, 1400))
  assert.equal(new Set(r2.cues.map((c) => c.id)).size, 4)
  assert.equal(cueIndex(r2.cues)(1750).active.length, 2)
})
test('timestamp parsing, rounding, and invalid sources', () => {
  assert.equal(srtTime(360000001), '100:00:00,001')
  assert.equal(readTime('00:00:03.2'), 3200)
  assert.equal(prettyTime(3200), '3.20')
  assert.equal(prettyTime(59999), '01:00.00')
  assert.equal(prettyTime(12801, true), '12.801')
  for (const text of [
    '',
    'not an SRT',
    '1\n00:00:00,000 --> 00:00:00,000\nEmpty',
    '00:60:00,000 --> 01:00:10,000\nOops',
    '1\n00:00:00,000 --> 00:00:00,300\n',
    '1\n00:00:00,000 --> 00:00:01,000\nTest\n2\n00:00:01,200 --> 00:00:02,100\nNext',
  ])
    assert.throws(() => parseSrt(text))
})

import { parsePosition } from '../src/subtitles.ts'
test('fine time entry accepts decimal seconds and timecodes without ambiguous frames', () => {
  assert.equal(parsePosition('3.201 s'), 3201)
  assert.equal(parsePosition('1:01.040'), 61040)
  assert.equal(parsePosition('00:03:11,121'), 191121)
  for (const v of ['', '-1', '1:60.00', 'NaN', '3.44.0', '1:02:00:05']) assert.equal(parsePosition(v), null)
})

test('wording edits are explicit, validated and keep their original timing and style', () => {
  const original = { setup: 'And the winner is…', reveal: 'BLUE!' }
  const chosen = reviseText(original, { setup: 'The winner…', reveal: ' <i>Blue!</i>  ' })
  const result = planSplit(cue, offset, 3200, 80, chosen)
  assert.deepEqual(
    [result.first?.start, result.first?.end, result.second.start, result.second.end],
    [800, 3120, 3200, 4800],
  )
  assert.equal(result.first?.text, 'The winner…')
  assert.equal(result.second.text, '<i>Blue!</i>')
  assert.equal(result.reveal.count, 5)
  assert.equal(cue.text, 'And the winner is… BLUE!')
  for (const reveal of [
    '',
    ' ',
    '<b></b>',
    '<b>open',
    'word\n\nextra',
    'Next\n00:00:01,000 --> 00:00:02,500',
    'x\0y',
  ]) {
    assert.throws(() => reviseText(original, { ...original, reveal }))
  }
  assert.equal(reviseText({ setup: '', reveal: 'Hi' }, original).setup, '')
})

test('The SRT limit is inclusive and oversized input is rejected before reading any bytes', async () => {
  assert.equal(MAX_SRT_BYTES, 16_777_216)
  assert.equal(srtSizeIssue(MAX_SRT_BYTES), '')
  const source = '1\n00:00:01,000 --> 00:00:02,000\nHello\n'
  const exact = new File([source, ' '.repeat(MAX_SRT_BYTES - source.length)], 'exact.srt')
  assert.equal((await readSrtFile(exact)).cues[0].text, 'Hello')
  const large = new File([exact, 'x'], 'large.srt')
  let reads = 0
  large.arrayBuffer = async () => {
    reads++
    return new ArrayBuffer(0)
  }
  await assert.rejects(() => readSrtFile(large), /16 MiB/)
  assert.equal(reads, 0)
})
