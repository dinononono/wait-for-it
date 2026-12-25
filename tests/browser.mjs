import { scratch } from './scratch.mjs'
import { chromium, webkit, firefox } from 'playwright-core'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { mkdirSync, readFileSync } from 'node:fs'
import assert from 'node:assert/strict'

const path = scratch()
mkdirSync(path, { recursive: true })
const name = process.env.BROWSER_ENGINE || 'chrome'
const browser = await (name === 'chrome'
  ? chromium.launch({ channel: 'chrome', headless: true, chromiumSandbox: true, args: ['--mute-audio'] })
  : name === 'webkit'
    ? webkit.launch({ headless: true })
    : firefox.launch({ headless: true, firefoxUserPrefs: { 'media.volume_scale': '0.0' } }))
const origin = process.env.TEST_URL || pathToFileURL(resolve('portable/Wait for It.html')).href
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true })
const page = await ctx.newPage()
if (name === 'webkit')
  await page.addInitScript(() =>
    document.addEventListener(
      'play',
      (e) => {
        if (e.target instanceof HTMLMediaElement) e.target.muted = true
      },
      true,
    ),
  )
const errors = []
page.on('pageerror', (err) => {
  errors.push(err.message)
  console.log('PAGE ERROR', err.message)
})
page.on('console', (msg) => {
  if (msg.type() === 'error' || msg.type() === 'warning') console.log(msg.type(), msg.text().slice(0, 280))
})
page.setDefaultTimeout(7000)
const snap = async (name) => {
  await page.waitForTimeout(260)
  await page.screenshot({ path: path + '/' + name + '.png', fullPage: true })
}
const waitForVideo = (ms) =>
  page.waitForFunction(
    (ms) => {
      const v = document.querySelector('video')
      return v && !v.seeking && v.readyState >= 2 && v.currentTime * 1000 >= ms
    },
    ms,
    { polling: 8 },
  )
const info = async () =>
  console.log(
    await page.evaluate(() => ({
      stage: document.querySelector('.edit-panel')?.className,
      t: document.querySelector('video')?.currentTime,
      copy: document.querySelector('main')?.innerText.slice(0, 400),
      width: document.body.scrollWidth,
      height: document.body.scrollHeight,
    })),
  )
const btn = (name) => page.getByRole('button', { name, exact: true })
const word = (name) => page.locator('button.word').filter({ hasText: name }).first()
async function seek(ms) {
  await page.locator('input[aria-label="Seek video"]').evaluate((el, t) => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, t)
    el.dispatchEvent(new Event('input', { bubbles: true }))
  }, ms)
  await page.waitForFunction((t) => {
    const v = document.querySelector('video')
    return !v.seeking && Math.abs(v.currentTime * 1000 - t) < 9
  }, ms)
}
try {
  console.log(name, browser.version())
  const requests = []
  page.on('request', (req) => {
    if (req.url().includes('/samples/')) requests.push(req.url())
  })
  await page.goto(origin)
  await page.waitForSelector('.start-desk')
  assert.deepEqual(requests, [], 'The start screen must not fetch samples')
  assert.equal(await page.locator('video').count(), 0)
  await btn('Race 5 s').click()
  await btn('Skip to edit').click()
  await waitForVideo(1990)
  await page.evaluate(() => document.fonts.ready)
  await snap('01-initial')
  await info()
  await word('BLUE!').click()
  await snap('02-armed')
  await page.keyboard.down('Space')
  await waitForVideo(1500)
  await snap('03-hold')
  assert.equal(await page.locator('.subtitle').innerText(), 'And the winner is…')
  await waitForVideo(3375)
  await page.keyboard.up('Space')
  await page.waitForSelector('.review-panel')
  await page.waitForFunction(() =>
    document.querySelector('.preview-status')?.innerText.includes('Playing the proposed edit'),
  )
  await page.waitForFunction(() => document.querySelector('video').paused)
  const pauseTime = await page.locator('video').evaluate((v) => v.currentTime)
  assert.ok(pauseTime >= 4.74 && pauseTime < 4.84, 'Auto preview stopped at ' + pauseTime)
  await snap('04-review')
  await info()
  assert.match(await page.locator('.primary-time').innerText(), /3\.20 s/)
  const rawRelease = await page.locator('.original-time').innerText()
  await page.keyboard.press('ArrowRight')
  assert.match(await page.locator('.primary-time').innerText(), /3\.24 s/)
  await page.keyboard.press('ArrowLeft')
  await snap('05-adjust')
  await page.keyboard.press('Space')
  await waitForVideo(2230)
  assert.equal(await page.locator('.subtitle').innerText(), 'And the winner is…')
  await waitForVideo(3410)
  assert.equal(await page.locator('.subtitle').innerText(), 'BLUE!')
  await page.keyboard.press('Enter')
  await page.waitForSelector('.applied-panel')
  await seek(2000)
  await snap('06-applied')
  await info()
  assert.match(await page.locator('.delay').innerText(), /2\.40 s/)
  await btn('Original').click()
  assert.equal(await page.locator('.subtitle').innerText(), 'And the winner is… BLUE!')
  await btn('Edited').click()
  assert.equal(await page.locator('.subtitle').innerText(), 'And the winner is…')
  const download = page.waitForEvent('download')
  await btn('Export SRT').click()
  const file = await download
  await file.saveAs(path + '/Race.timed.srt')
  assert.equal(
    readFileSync(path + '/Race.timed.srt', 'utf8'),
    '1\n00:00:00,800 --> 00:00:03,120\nAnd the winner is…\n\n2\n00:00:03,200 --> 00:00:04,800\nBLUE!\n',
  )
  await btn('Original').click()
  await page.locator('.delay').click()
  await btn('Update edit').waitFor()
  assert.equal(await page.locator('.original-time').innerText(), rawRelease)
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('Escape')
  assert.equal(await btn('Original').getAttribute('aria-pressed'), 'true')
  assert.equal(await page.locator('.subtitle').innerText(), 'And the winner is… BLUE!')
  await btn('Edited').click()
  await page.keyboard.press('r')
  await page.keyboard.press('ArrowRight')
  await btn('Update edit').click()
  assert.match(await page.locator('.delay').innerText(), /2\.44 s/)
  await page.keyboard.press('Control+z')
  assert.match(await page.locator('.delay').innerText(), /2\.40 s/)
  await page.keyboard.press('Control+Shift+z')
  assert.match(await page.locator('.delay').innerText(), /2\.44 s/)
  await page.keyboard.press('Control+z')
  await page.keyboard.press('r')
  await page.keyboard.press('Enter') // A no-op revision should not create an undo item.
  await page.keyboard.press('Control+z')
  await page.waitForSelector('.browse')
  assert.equal(await page.locator('.subtitle').innerText(), 'And the winner is… BLUE!')
  await btn('Open files').click()
  await snap('07-open')
  await btn('Close').click()
  await page.evaluate(() => document.activeElement.blur())
  await page.keyboard.press('?')
  await snap('08-keys')
  await page.keyboard.press('Escape')
  assert.deepEqual(errors, [])
  console.log(
    'PASS: hold, review, precise nudge, replay, apply, compare, export, reopen, cancel, undo and redo',
  )
} catch (err) {
  await info().catch(() => {})
  await snap('failure').catch(() => {})
  console.error(err.message.slice(0, 700), err.stack?.split('\n').slice(-2))
  process.exitCode = 1
} finally {
  await browser.close()
}
