import { scratch } from './scratch.mjs'
// Optional acceptance check against the full InSight 360° WebM. Nothing is
// downloaded by this test. Supply the file identified in notes/credits.md.
import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
import { readFileSync, writeFileSync, mkdirSync, statSync } from 'node:fs'
import { resolve, join } from 'node:path'
import { pathToFileURL } from 'node:url'

const file = process.argv[2]
if (!file || statSync(file).size !== 392116206)
  throw Error('Pass the full 2018 InSight WebM listed in notes/credits.md.')
const dest = scratch()
mkdirSync(dest, { recursive: true })
const pair = join(dest, 'FullLength.srt')
// A deliberately merged, long cue. Use real text, but independent trial timings.
const input =
  [
    '1\n00:02:39,800 --> 00:02:41,800\n20 meters.',
    '2\n00:02:41,800 --> 00:02:59,900\n17 meters. Standing by for touchdown.\n<i>Touchdown confirmed!</i>',
    '3\n00:02:59,900 --> 00:03:02,760\n[cheering]\nInSight is on the surface of Mars!',
  ]
    .join('\n\n')
    .replaceAll('\n', '\r\n') + '\r\n'
writeFileSync(pair, input)
const browser = await chromium.launch({
  channel: 'chrome',
  headless: true,
  chromiumSandbox: true,
  args: ['--mute-audio'],
})
const p = await browser.newPage({
  viewport: { width: 1440, height: 900 },
  acceptDownloads: true,
  reducedMotion: 'reduce',
})
const q = (s) => p.locator(s)
const btn = (name) => p.getByRole('button', { name, exact: true })
const errors = [],
  requests = []
p.on('pageerror', (e) => errors.push(e.message))
p.on('request', (r) => {
  if (/^https?:/.test(r.url())) requests.push(r.url())
})
p.setDefaultTimeout(22000)
const save = async (name) => p.screenshot({ path: join(dest, name + '.png'), fullPage: true })
try {
  await p.goto(pathToFileURL(resolve('portable/Wait for It.html')).href)
  const chooser = p.waitForEvent('filechooser')
  await btn('Open files').click()
  await (await chooser).setFiles([resolve(file), resolve(pair)])
  await btn('Open in editor').click()
  await q('dialog').waitFor({ state: 'hidden' })
  await p.waitForFunction(() => {
    const v = document.querySelector('video')
    return v && !v.seeking && v.readyState > 1 && v.currentTime > 159
  })
  const info = await q('video').evaluate((v) => [v.videoWidth, v.videoHeight, v.duration])
  assert.deepEqual(info.slice(0, 2), [3840, 2160])
  assert.ok(info[2] > 215 && info[2] < 216)
  console.log('Original archive', info.join(' '), statSync(file).size, 'bytes, external file picker')
  await btn('Next caption').click()
  await btn('Touchdown').click()
  assert.match(await q('.prompt').innerText(), /second/)
  assert.equal(await q('.word.example').count(), 0)
  await save('selected')
  await p.keyboard.down('Space')
  await p.waitForFunction(() => {
    const v = document.querySelector('video')
    return !v.paused && !v.seeking && v.currentTime >= 166
  })
  assert.equal(await q('.subtitle').innerText(), '17 meters. Standing by for touchdown.')
  await save('holding')
  await p.waitForFunction(
    () => {
      const v = document.querySelector('video')
      return !v.paused && !v.seeking && v.currentTime >= 178.49
    },
    null,
    { polling: 7, timeout: 36000 },
  )
  await p.keyboard.up('Space')
  await q('.review-panel').waitFor()
  await p.waitForFunction(() => !document.querySelector('.primary-time').innerText.includes('Checking'))
  await p.waitForTimeout(450)
  await save('review')
  const details = (await q('.mark-details').innerText()).replace(/\s+/g, ' ')
  console.log(details)
  const timing = await q('.wave').getAttribute('aria-valuenow')
  assert.ok(Math.abs(Number(timing) - 178295) < 40, 'Expect a nearby frame at the audio onset. ' + details)
  assert.match(details, /Suggested/)
  await btn('Apply split').click()
  await q('.applied-panel').waitFor()
  const got = p.waitForEvent('download')
  await btn('Export SRT').click()
  const download = await got
  assert.equal(download.suggestedFilename(), 'FullLength.timed.srt')
  const path = join(dest, download.suggestedFilename())
  await download.saveAs(path)
  const stamp = '00:02:58,' + timing.slice(-3)
  const expected = input
    .replace('00:02:59,900\r\n17', stamp + '\r\n17')
    .replace('\r\n3\r\n00:02:59', '\r\n4\r\n00:02:59')
    .replace('\r\n<i>Touchdown', '\r\n\r\n3\r\n' + stamp + ' --> 00:02:59,900\r\n<i>Touchdown')
  assert.equal(readFileSync(path, 'utf8'), expected)
  assert.equal(readFileSync(pair, 'utf8'), input)
  assert.deepEqual(errors, [])
  assert.deepEqual(requests, [])
  console.log(
    'PASS: large 4K VP9/Opus file, late 18.10 s cue, real hold and export, italics and CRLF intact. No HTTP requests.',
  )
} catch (error) {
  await save('failure').catch(() => {})
  console.error(error, errors)
  process.exitCode = 1
} finally {
  await browser.close()
}
