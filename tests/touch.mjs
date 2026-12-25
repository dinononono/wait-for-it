import { scratch } from './scratch.mjs'
// Actual touch events in a mobile-sized Chromium viewport. Exercise a lost hold,
// holding outside the key, a plausible wrong word, and a non-audio path.
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { mkdirSync, readFileSync } from 'node:fs'

const out = scratch()
mkdirSync(out, { recursive: true })
const browser = await chromium.launch({
  channel: 'chrome',
  headless: true,
  chromiumSandbox: true,
  args: ['--mute-audio'],
})
const p = await browser.newPage({
  viewport: { width: 375, height: 667 },
  isMobile: true,
  hasTouch: true,
  acceptDownloads: true,
})
const cdp = await p.context().newCDPSession(p)
const q = (s) => p.locator(s)
const btn = (name) => p.getByRole('button', { name, exact: true })
const errors = []
p.on('pageerror', (e) => errors.push(e.message))
p.setDefaultTimeout(8000)
const snap = async (name) => p.screenshot({ path: join(out, name + '.png'), fullPage: true })
const ready = async (t) =>
  p.waitForFunction(
    (t) => {
      const v = document.querySelector('video')
      return !v.seeking && !v.paused && v.currentTime >= t
    },
    t,
    { polling: 8 },
  )
const point = async (s) => {
  const box = await q(s).boundingBox()
  assert.ok(box && box.y + box.height <= 667, s + ' is below the fold')
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 }
}
const send = (type, point) =>
  cdp.send('Input.dispatchTouchEvent', { type, touchPoints: point ? [point] : [] })
try {
  await p.goto(process.env.TEST_URL || pathToFileURL(resolve('portable/Wait for It.html')).href)
  await btn('Race 5 s').tap()
  await q('.intro').waitFor()
  await p.evaluate(() => document.fonts.ready)
  await point('.preview-action')
  await btn('Skip to edit').tap()
  await btn('Select “BLUE!”').tap()
  const key = await point('.keycap')
  await send('touchStart', key)
  await ready(1.05)
  await send('touchCancel')
  await q('.armed').waitFor()
  await send('touchStart', key)
  await ready(1.14)
  assert.ok(Math.abs((await point('.keycap')).y - key.y) < 3.2)
  await send('touchMove', { x: 75, y: key.y - 90 })
  await snap('hold')
  await ready(3.39)
  await send('touchEnd')
  await p.waitForFunction(() => document.querySelector('.primary-time')?.innerText.includes('3.20 s'))
  await btn('Apply split').tap()
  const save = p.waitForEvent('download')
  await btn('Export SRT').tap()
  const file = await save
  const name = join(out, file.suggestedFilename())
  await file.saveAs(name)
  assert.deepEqual(readFileSync(name), readFileSync('examples/Race.timed.srt'))
  console.log('PASS: touch cancel, release beyond key, visible controls and Race download')
  await btn('Mars landing').tap()
  await q('.intro').waitFor()
  await point('.preview-action')
  await btn('Skip to edit').tap()
  await btn('Select “Touchdown confirmed!”').tap()
  const mars = await point('.keycap')
  await send('touchStart', mars)
  await ready(1.28)
  const motion = (await point('.keycap')).y - mars.y
  console.log('Mars button shift', motion)
  await snap('second')
  await ready(2.73)
  await send('touchEnd')
  await q('.check-timing .action-link').waitFor()
  await snap('early')
  await q('.check-timing .action-link').tap()
  await p.waitForFunction(() => document.querySelector('.primary-time')?.innerText.includes('5.20 s'))
  await btn('Discard preview').tap()
  await btn('Mute').tap()
  await btn('Use 5.20 s').tap()
  await q('.review-panel').waitFor()
  assert.match(await q('.original-time').innerText(), /Your frame/)
  await btn('Apply split').tap()
  await q('.applied-panel').waitFor()
  assert.doesNotMatch(await q('.subtitle').innerText(), /confirmed/)
  assert.equal(await p.evaluate(() => document.body.scrollWidth), 375)
  assert.deepEqual(errors, [])
  console.log('PASS: wrong occurrence recovery, muted timing, no page exceptions')
} catch (e) {
  await snap('failure').catch(() => {})
  console.error(e, errors)
  process.exitCode = 1
} finally {
  await browser.close()
}
