import { scratch } from './scratch.mjs'
import { chromium } from 'playwright-core'
import { resolve, join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { mkdirSync, readFileSync } from 'node:fs'
import assert from 'node:assert/strict'

const root = process.env.FIXTURES || 'test-results/fixtures'
const out = scratch()
mkdirSync(out, { recursive: true })
const browser = await chromium.launch({
  channel: 'chrome',
  headless: true,
  chromiumSandbox: true,
  args: ['--mute-audio'],
})
const origin = process.env.TEST_URL || pathToFileURL(resolve('portable/Wait for It.html')).href
const errors = []
const leaks = new Set()
const ctx = await browser.newContext({ viewport: { width: 1366, height: 768 }, acceptDownloads: true })
const p = await ctx.newPage()
p.on('pageerror', (e) => {
  console.log(e.message)
  errors.push(e.message)
})
p.on('request', (r) => {
  if (r.url().startsWith('http') && !r.url().startsWith(new URL(origin).origin))
    leaks.add(r.url().slice(0, 96))
})
p.setDefaultTimeout(7000)
const q = (selector) => p.locator(selector)
const btn = (name) => p.getByRole('button', { name, exact: true })
const pick = (name) => q('button.word').filter({ hasText: name }).first().click()
const shot = async (name) => {
  await p.waitForTimeout(240)
  await p.screenshot({ path: join(out, name + '.png'), fullPage: true })
}
const text = async (selector) => (await q(selector).first().innerText()).replace(/\s+/g, ' ').trim()
const videoTime = async (ms) =>
  p.waitForFunction(
    (ms) => {
      const v = document.querySelector('video')
      return v && !v.seeking && v.readyState >= 2 && v.currentTime * 1000 >= ms
    },
    ms,
    { polling: 10 },
  )
async function seek(ms) {
  await q('input[aria-label="Seek video"]').evaluate((el, t) => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, t)
    el.dispatchEvent(new Event('input', { bubbles: true }))
  }, ms)
  await p.waitForFunction((t) => {
    const v = document.querySelector('video')
    return !v.seeking && Math.abs(v.currentTime * 1000 - t) < 9
  }, ms)
}
async function download(name) {
  const promise = p.waitForEvent('download')
  await btn('Export SRT').click()
  const file = await promise
  const path = join(out, name + '.srt')
  await file.saveAs(path)
  return readFileSync(path, 'utf8')
}
async function local(video, sub) {
  await btn('Open files').click()
  await q('input[type=file]').first().setInputFiles(video)
  await q('input[type=file]').nth(1).setInputFiles(sub)
  await btn('Open in editor').click()
  if (await btn('Discard and open').isVisible()) await btn('Discard and open').click()
  await p.waitForSelector('dialog', { state: 'detached' })
  await videoTime(0)
}
async function review() {
  await p.waitForSelector('.review-panel')
  await p.waitForFunction(() => !document.querySelector('.primary-time')?.innerText.includes('Checking'))
  await p.waitForFunction(() => document.querySelector('video').paused)
  console.log('Review:', await text('.mark-details'), 'playhead', await text('.clock'))
}
async function sample(name) {
  await btn('Open files').click()
  await q('dialog').getByRole('button', { name, exact: true }).click()
  if (await btn('Discard and open').isVisible()) await btn('Discard and open').click()
  await p.waitForSelector('dialog', { state: 'detached' })
  await videoTime(0)
}
try {
  await p.goto(origin)
  await btn('Race 5 s').click()
  await btn('Skip to edit').click()
  await videoTime(1999)
  await pick('BLUE!')
  const key = q('.keycap')
  const box = await key.boundingBox()
  await p.keyboard.down('Space')
  await p.keyboard.down('Space')
  await p.keyboard.press('Escape')
  await p.keyboard.up('Space')
  await p.waitForSelector('.armed')
  assert.equal(await text('.clock'), '2.00 s')
  await p.keyboard.down('Space')
  await p.waitForSelector('.holding')
  await p.evaluate(() => window.dispatchEvent(new Event('blur')))
  await p.keyboard.up('Space')
  await p.waitForSelector('.armed')
  await key.click()
  assert.equal(await q('.review-panel').count(), 0)
  await p.mouse.move(box.x + 44, box.y + 24)
  await p.mouse.down()
  await p.waitForSelector('.holding')
  const down = await key.boundingBox()
  assert.ok(Math.abs(down.y - box.y) < 4, 'Key moved between stages')
  await p.mouse.move(77, 388)
  await videoTime(3315)
  await p.mouse.up()
  await review()
  const mark1 = await text('.original-time')
  await shot('mouse')
  assert.match(await text('.primary-time'), /3\.20 s/)
  await p.keyboard.press('Escape')
  await btn('Start without holding').click()
  await videoTime(3485)
  await btn('Mark now').click()
  await review()
  assert.notEqual(await text('.original-time'), mark1)
  const wave = await q('.wave').boundingBox()
  await p.mouse.move(wave.x + wave.width * 0.4, wave.y + 20)
  await p.mouse.down()
  await p.mouse.move(wave.x + wave.width * 0.78, wave.y + 52, { steps: 8 })
  await p.mouse.up()
  assert.match(await text('.primary-time'), /Adjusted/)
  await q('.original-time').click()
  assert.equal(
    (await text('.primary-time')).split(' ').at(-2),
    (await text('.original-time')).split(' ').at(-2),
  )
  await p.keyboard.press('Escape')
  for (const ms of [0, 800, 4800, 4920]) {
    await seek(ms)
    await btn('Use this frame').click()
    assert.equal(await q('.review-panel').count(), 0)
  }
  await seek(4600)
  await btn('Use this frame').click()
  await review()
  assert.match(await text('.warning'), /0\.20 s/)
  await shot('reading-risk')
  await q('.warning .action-link').click()
  assert.match(await text('.primary-time'), /3\.20 s/)
  assert.match(await text('.original-time'), /4\.60 s/)
  assert.equal(await q('.warning').count(), 0)
  await p.keyboard.press('Escape')
  console.log(
    'PASS: keyboard, lost focus, mouse capture, alternate mark, drag, invalid frames, reading warnings',
  )
  await sample('Mars landing')
  await btn('Skip to edit').click()
  await btn('Touchdown').click()
  assert.equal(await q('.word.selected').count(), 2)
  assert.match(await text('.prompt'), /second/)
  await shot('mars-select')
  await p.keyboard.down('Space')
  await videoTime(3450)
  assert.equal(await text('.subtitle'), '17 meters. Standing by for touchdown.')
  await videoTime(5420)
  await p.keyboard.up('Space')
  await review()
  await shot('mars-review')
  assert.match(await text('.primary-time'), /5\.20 s/)
  await btn('Apply split').click()
  const mars = await download('Mars.timed')
  assert.equal(mars, readFileSync('examples/Mars.timed.srt', 'utf8'))
  await seek(5160)
  assert.ok(!(await text('.subtitle')).includes('confirmed'))
  await seek(5200)
  assert.match(await text('.subtitle'), /^Touchdown confirmed!/)
  await btn('Open files').click()
  await q('input[type=checkbox]').check()
  await q('input[type=file]').nth(1).setInputFiles(join(out, 'Mars.timed.srt'))
  await btn('Open in editor').click()
  await p.waitForSelector('dialog', { state: 'detached' })
  await seek(5200)
  assert.match(await text('.subtitle'), /^Touchdown confirmed!/)
  assert.equal(await download('Mars.reimported'), mars)
  console.log('PASS: second Touchdown, real SRT download and re-import with current video')
  await local(join(root, 'alternate-30.mp4'), join(root, 'alternate.srt'))
  await btn('Next caption').click()
  await pick('BLUE!')
  await p.keyboard.down('Space')
  await videoTime(4000)
  await p.keyboard.up('Space')
  await review()
  await shot('alternate-30')
  const time = Number((await text('.primary-time')).split(' ').at(-2))
  assert.ok(Math.abs(time - 3.76) < 0.033, 'Local onset drift ' + time)
  await btn('Apply split').click()
  const split = await download('alternate')
  assert.match(split, /<i>And the winner is…<\/i>/)
  assert.match(split, /<i>BLUE!<\/i>/)
  assert.ok(split.startsWith('1\r\n00:00:00,000 --> 00:00:00,720\r\n<i>Bienvenidos.</i>'))
  assert.ok(split.endsWith('00:00:05,200 --> 00:00:05,520\r\nFin. 🏁\r\n'))
  await p.keyboard.press('Meta+z')
  await p.waitForSelector('.browse')
  assert.equal(await download('original'), readFileSync(join(root, 'alternate.srt'), 'utf8'))
  await p.keyboard.press('Meta+Shift+z')
  await p.waitForSelector('.applied')
  await btn('Open files').click()
  await q('dialog').getByRole('button', { name: 'Race', exact: true }).click()
  await btn('Keep editing').click()
  assert.ok((await text('.filename')).includes('alternate'))
  console.log(
    'PASS: 29.97 fps shifted third-party-format clip, nested italics, CRLF, undo/redo, discard guard',
  )
  await local(join(root, 'silent-mobile.mp4'), join(root, 'custom.srt'))
  await q('.count').click()
  const find = q('input[type=search]')
  await find.fill('获胜')
  await find.press('Space')
  assert.equal(await find.inputValue(), '获胜 ')
  await q('.cue-row').first().click()
  await shot('portrait')
  await pick('蓝色')
  await p.keyboard.down('Space')
  await videoTime(2500)
  await p.keyboard.up('Space')
  await review()
  await shot('silent')
  assert.match(await text('.check-timing'), /Check timing/)
  assert.ok(!(await text('.primary-time')).includes('Suggested'))
  await p.keyboard.press('Escape')
  await seek(2750)
  await btn('Use this frame').click()
  await btn('Apply split').click()
  const chinese = await download('Chinese')
  assert.ok(chinese.includes('获胜者是\n\n3\n00:00:02,750 --> 00:00:03,840\n蓝色！'))
  await btn('Open files').click()
  await q('input[type=checkbox]').check()
  await q('input[type=file]')
    .nth(1)
    .setInputFiles({
      name: 'invalid.srt',
      mimeType: 'text/plain',
      buffer: Buffer.from('this is not a subtitle'),
    })
  await btn('Open in editor').click()
  await p.waitForSelector('[role="alert"]')
  await shot('malformed')
  await btn('Close').click()
  assert.equal(await download('preserved'), chinese)
  console.log('PASS: silent vertical video, search, Chinese, visual mark, malformed SRT recovery')
  await local(join(root, 'Race.webm'), 'public/samples/Race.srt')
  await pick('BLUE!')
  await p.keyboard.down('Space')
  await videoTime(3425)
  await p.keyboard.up('Space')
  await review()
  await shot('webm')
  await p.keyboard.press('Escape')
  console.log('PASS: WebM import and playback')
  await local(join(root, 'uneven.mp4'), 'public/samples/Race.srt')
  await pick('BLUE!')
  await p.keyboard.down('Space')
  await videoTime(3400)
  await p.keyboard.up('Space')
  await review()
  assert.match(await text('.primary-time'), /3\.20 s/)
  await p.keyboard.press('ArrowRight')
  assert.match(await text('.primary-time'), /3\.28 s/)
  await p.keyboard.press('ArrowLeft')
  await q('select').selectOption('2')
  assert.match(await text('.gap'), /160 ms/)
  await btn('Apply split').click()
  const uneven = await download('uneven')
  assert.ok(uneven.includes('00:00:00,800 --> 00:00:03,040'))
  assert.ok(uneven.includes('00:00:03,200 --> 00:00:04,800'))
  console.log('PASS: variable-rate media, presentation-time stepping and two real frame intervals')
  assert.deepEqual([...leaks], [])
  assert.deepEqual(errors, [])
  console.log('PASS: no external requests, no page exceptions')
} catch (error) {
  await shot('failure').catch(() => {})
  console.error(
    error.message.slice(0, 500),
    error.stack?.split('\n').slice(-3),
    (await p.locator('body').innerText()).slice(0, 520),
  )
  process.exitCode = 1
} finally {
  await browser.close()
}
