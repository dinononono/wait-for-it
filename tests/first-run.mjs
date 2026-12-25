import { scratch } from './scratch.mjs'
// A first visit, including an unassisted personal file and an independent download.
// Drive the public UI. Read media times but never set a synthetic mark.
import { chromium, webkit, firefox } from 'playwright-core'
import assert from 'node:assert/strict'
import { mkdirSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

const engine = process.env.BROWSER_ENGINE || 'chrome'
const out = scratch()
mkdirSync(out, { recursive: true })
const browser = await (engine === 'chrome'
  ? chromium.launch({ channel: 'chrome', headless: true, chromiumSandbox: true, args: ['--mute-audio'] })
  : engine === 'webkit'
    ? webkit.launch()
    : firefox.launch({ firefoxUserPrefs: { 'media.volume_scale': '0.0' } }))
const p = await browser.newPage({ acceptDownloads: true, viewport: { width: 1440, height: 900 } })
if (engine === 'webkit')
  await p.addInitScript(() =>
    document.addEventListener(
      'play',
      (e) => {
        if (e.target instanceof HTMLMediaElement) e.target.muted = true
      },
      true,
    ),
  )
const issues = [],
  net = []
p.on('pageerror', (e) => issues.push(e.message))
p.on('request', (r) => {
  if (/^https?:/.test(r.url())) net.push(r.url())
})
const q = (s) => p.locator(s)
const btn = (name) => p.getByRole('button', { name, exact: true })
const snap = async (tag) => {
  await p.waitForTimeout(245)
  await p.screenshot({ path: join(out, tag + '.png'), fullPage: true })
}
const wait = async (time, limit = 5000) =>
  p.waitForFunction(
    (t) => {
      const v = document.querySelector('video')
      return v && !v.seeking && v.readyState >= 2 && v.currentTime >= t
    },
    time,
    { timeout: limit, polling: 9 },
  )
const text = async (s) => (await q(s).innerText()).trim()
const download = async (button, name, ref) => {
  const saved = p.waitForEvent('download')
  await button.click()
  const d = await saved
  assert.equal(d.suggestedFilename(), name)
  const file = join(out, name)
  await d.saveAs(file)
  if (ref) assert.deepEqual(readFileSync(file), readFileSync(ref))
  return file
}
const expectTime = async (s) =>
  p.waitForFunction((t) => {
    const v = document.querySelector('video')
    return !v.seeking && v.paused && Math.abs(v.currentTime - t) < 0.015
  }, s)
p.setDefaultTimeout(8000)
try {
  console.log(engine, browser.version())
  await p.goto(process.env.TEST_URL || pathToFileURL(resolve('portable/Wait for It.html')).href)
  await p.evaluate(() => document.fonts.ready)
  await q('.start-desk').waitFor()
  assert.equal(await q('video,.intro,.screen,.subtitle,.file-flow').count(), 0)
  assert.doesNotMatch(await text('body'), /BLUE!|Touchdown confirmed!/)
  await snap('empty-project')
  for (const name of ['Race', 'Mars']) {
    const race = name === 'Race',
      file = name + '.mp4'
    const reveal = race ? 'BLUE!' : 'Touchdown confirmed!'
    const setup = race ? 'And the winner is…' : '17 meters. Standing by for touchdown.'
    const still = race ? 2 : 4.12,
      target = race ? 3.2 : 5.2
    await btn(race ? 'Race 5 s' : 'Mars landing').click()
    await q('.intro').waitFor()
    await expectTime(race ? 0.64 : 0.48)
    assert.ok(!(await text('body')).includes(reveal))
    assert.equal(await btn('Export SRT').isDisabled(), true)
    await snap(name + '01-first')
    await btn('Play original').click()
    await wait(race ? 1.29 : 1.6)
    assert.ok((await text('.subtitle')).includes(reveal))
    await snap(name + '02-original')
    await q('.word').first().waitFor({ timeout: 17500 })
    await expectTime(still)
    assert.ok((await text('.subtitle')).includes(reveal))
    assert.equal(await btn('Export SRT').isDisabled(), true)
    await snap(name + '03-select')
    await btn('Select “' + reveal + '”').click()
    assert.equal(await q('.word.selected').count(), race ? 1 : 2)
    if (!race) assert.match(await text('.prompt'), /second/)
    const resting = await q('.keycap').boundingBox()
    assert.equal(await btn('Export SRT').isDisabled(), true)
    await p.keyboard.press('Control+s')
    assert.match(await text('.notices'), /selection/)
    await snap(name + '04-armed')
    await p.keyboard.press('Space')
    await q('.retry').waitFor()
    await snap(name + '05-retry')
    await p.keyboard.down('Space')
    await wait(race ? 1.5 : 2.32)
    assert.equal(await text('.subtitle'), setup)
    assert.ok(Math.abs((await q('.keycap').boundingBox()).y - resting.y) < 3.2)
    assert.match(await text('.hold-prompt'), race ? /Blue/ : /second/)
    assert.equal(await q('.wave').count(), 0)
    await snap(name + '06-hold')
    await wait(target + 0.189)
    await p.keyboard.up('Space')
    await q('.review-panel').waitFor()
    await p.waitForFunction(() => document.querySelector('.primary-time').innerText.includes('Suggested'))
    assert.ok((await text('.primary-time')).includes(target.toFixed(2) + ' s'))
    await snap(name + '07-review')
    await p.waitForFunction(() =>
      document.querySelector('.preview-status')?.innerText.includes('Playing the proposed edit'),
    )
    await wait(target - 0.68)
    assert.equal(await text('.subtitle'), setup)
    await snap(name + '08-auto')
    await wait(target + 0.12)
    assert.equal(await text('.subtitle'), reveal)
    await p.waitForFunction(() => document.querySelector('video').paused)
    console.log(name, (await text('.mark-details')).replace(/\s+/g, ' '))
    await p.keyboard.press('Enter')
    await q('.applied-panel').waitFor()
    await expectTime(still)
    assert.equal(await text('.subtitle'), setup)
    await btn('Original').click()
    assert.ok((await text('.subtitle')).includes(reveal))
    await snap(name + '09-before')
    await btn('Edited').click()
    await snap(name + '10-after')
    if (race) {
      await btn('Mars landing').click()
      await btn('Keep editing').click()
      await q('.applied-panel').waitFor()
    }
    await download(btn('Export SRT'), name + '.timed.srt', 'examples/' + name + '.timed.srt')
    assert.match(await text('.receipt'), /original video/)
    await snap(name + '11-export')
    await download(q('.file-flow a'), file, 'public/samples/' + file)
    const input = await download(btn('Download ' + name + '.srt'), name + '.srt')
    assert.equal(
      readFileSync(input, 'utf8').trim(),
      readFileSync('public/samples/' + name + '.srt', 'utf8').trim(),
    )
    console.log(
      'PASS ' + name + ': original, retry, hold, automatic audition, comparison, video and SRT downloads',
    )
  }
  await btn('Open files').click()
  await snap('open')
  const videoName = 'Behind the scenes 2026 ' + 'An evening at the studio — '.repeat(5) + '01.mp4'
  const subName = 'Captions ' + '多语言字幕 '.repeat(12) + 'EN.srt'
  const file = (type) => q('input[type=file]').nth(type)
  const sub = '1\n00:00:00,800 --> 00:00:04,800\n<i>And the winner is… BLUE!</i>\n'
  await file(0).setInputFiles({
    name: videoName,
    mimeType: 'video/mp4',
    buffer: readFileSync('public/samples/Race.mp4'),
  })
  await file(1).setInputFiles({ name: subName, mimeType: 'application/x-subrip', buffer: Buffer.from(sub) })
  await snap('pair')
  await btn('Open in editor').click()
  await q('dialog').waitFor({ state: 'hidden' })
  assert.equal(await q('.filename span').textContent(), videoName)
  assert.equal(await q('.subname span').textContent(), subName)
  assert.equal(await q('.intro').count(), 0)
  assert.equal(await q('.word.example').count(), 0)
  const name = await q('.output-name').getAttribute('title')
  assert.equal(name, subName.replace('.srt', '.timed.srt'))
  await snap('external')
  await btn('BLUE!').click()
  await btn('Start without holding').click()
  await wait(3.39)
  await btn('Mark now').click()
  await q('.review-panel').waitFor()
  await p.waitForFunction(() => document.querySelector('.primary-time')?.innerText.includes('3.20'))
  await p.keyboard.press('ArrowRight')
  await p.waitForTimeout(1900)
  assert.ok((await text('.primary-time')).includes('3.24'))
  assert.ok(await q('video').evaluate((v) => v.paused))
  assert.equal(await q('.gap select').inputValue(), '0')
  await p.keyboard.press('ArrowLeft')
  await btn('Apply split').click()
  const output = await download(btn('Export SRT'), name)
  assert.equal(
    readFileSync(output, 'utf8'),
    '1\n00:00:00,800 --> 00:00:03,200\n<i>And the winner is…</i>\n\n2\n00:00:03,200 --> 00:00:04,800\n<i>BLUE!</i>\n',
  )
  assert.match(await text('.receipt'), /original video/)
  assert.equal(await text('.notices'), '')
  for (const [width, height] of [
    [320, 568],
    [393, 852],
    [900, 700],
    [1280, 720],
    [1440, 900],
  ]) {
    await p.setViewportSize({ width, height })
    assert.ok(
      await p.evaluate(() => {
        const flow = document.querySelector('.file-flow')
        const names = Array.from(document.querySelectorAll('.file-name'))
        return (
          document.body.scrollWidth <= innerWidth &&
          flow.scrollWidth <= flow.clientWidth + 1 &&
          names.every((n) => n.scrollWidth <= n.clientWidth + 1)
        )
      }),
      'Filename extensions should remain visible at ' + width,
    )
    if (width === 320) await snap('long-mobile')
  }
  await snap('external-export')
  assert.deepEqual(issues, [])
  if (!process.env.TEST_URL) assert.deepEqual(net, [])
  console.log(
    'PASS long names, file pairing, unassisted timing, cancelled audition, UTF-8 download and local-only processing',
  )
} catch (e) {
  await snap('failure').catch(() => {})
  console.error(e.message.slice(0, 420), e.stack?.split('\n').slice(-3), issues)
  process.exitCode = 1
} finally {
  await browser.close()
}
