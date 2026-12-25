// A new workspace must not mount a player or expose sample answers. Test the
// visible controls and compare actual download bytes to the reference tracks.
import { chromium } from 'playwright-core'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'

const browser = await chromium.launch({
  channel: 'chrome',
  chromiumSandbox: true,
  headless: true,
  args: ['--mute-audio'],
})
const p = await browser.newPage({ acceptDownloads: true, viewport: { width: 1280, height: 720 } })
p.setDefaultTimeout(8500)
const btn = (name) => p.getByRole('button', { name, exact: true })
const q = (s) => p.locator(s)
const text = async (s) => (await q(s).innerText()).trim()
const key = (k) => p.keyboard.press(k)
const home = btn('Wait for It. Back to start')
const pair = (name) => ['mp4', 'srt'].map((ext) => resolve('public/samples/' + name + '.' + ext))
const drop = (files, selector = '.start-files') => q(selector).drop({ files })
const choose = async (files, keyboard = false) => {
  const pending = p.waitForEvent('filechooser')
  if (keyboard) await key('Control+o')
  else await btn('Open files').click()
  const chooser = await pending
  assert.ok(chooser.isMultiple())
  await chooser.setFiles(files)
}
const issues = []
p.on('pageerror', (e) => issues.push(e.message))
p.on('request', (r) => {
  if (/^https?:/.test(r.url())) issues.push(r.url())
})
const enter = async (target, value) => {
  await q(target).click()
  await q('input.time-entry').fill(value)
  await key('Enter')
  await p.waitForFunction(() => !document.querySelector('video').seeking)
}
const output = async (name) => {
  const pending = p.waitForEvent('download')
  await btn('Export SRT').click()
  const d = await pending
  assert.equal(d.suggestedFilename(), name + '.timed.srt')
  return readFileSync(await d.path(), 'utf8')
}
const noMedia = async () => {
  await q('.start-files').waitFor()
  assert.equal(await q('video,.intro,.sample-tabs,.file-flow,.edit-panel,.screen').count(), 0)
  assert.doesNotMatch(await text('body'), /BLUE!|Touchdown confirmed!|Race\.mp4|Mars\.mp4|Export SRT/)
}
try {
  await p.goto(pathToFileURL(resolve('portable/Wait for It.html')).href)
  await noMedia()
  await key('?')
  await q('dialog.help-dialog').waitFor()
  await key('Escape')
  await q('dialog').waitFor({ state: 'detached' })
  await drop(
    [{ name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('not a caption') }],
    '.start-copy',
  )
  assert.match(await text('[role=alert]'), /UTF-8/)
  await key('Escape')
  const [video, sub] = pair('Race')
  await drop([sub])
  assert.equal(await text('.pair-heading'), 'Add your video')
  assert.equal(await btn('Open in editor').isEnabled(), false)
  await drop([video], '.start-header')
  assert.equal(await q('.export-plan strong').textContent(), 'Race.timed.srt')
  await btn('Clear files').click()
  await noMedia()
  // The oversize input is created in memory and is never saved to disk.
  await choose([video], true)
  await q('input[aria-label="Choose subtitles"]').evaluate((input) => {
    const dt = new DataTransfer()
    dt.items.add(new File([new Uint8Array(16 * 1024 * 1024 + 1)], 'oversized.srt'))
    input.files = dt.files
    input.dispatchEvent(new Event('change', { bubbles: true }))
  })
  assert.match(await text('[role=alert]'), /16 MiB/)
  assert.ok(await btn('Open in editor').isDisabled())
  await drop([{ name: 'bad.srt', mimeType: 'text/plain', buffer: Buffer.from('missing times') }])
  await btn('Open in editor').click()
  await q('[role=alert]').waitFor()
  assert.match(await text('[role=alert]'), /start and end/)
  assert.match(await q('.file-inputs').textContent(), /Race.mp4/)
  await drop([sub])
  await key('Enter')
  await btn('BLUE!').waitFor()
  assert.equal(await q('.word.example,.intro').count(), 0)
  await btn('BLUE!').click()
  await enter('button.clock', '2')
  await btn('Use this frame').click()
  await q('.review-panel').waitFor()
  assert.equal(await q('.gap select').inputValue(), '0')
  assert.equal(await q('[title="Use the sample timing"]').count(), 0)
  await home.click()
  await btn('Keep editing').click()
  await btn('Apply split').click()
  await home.click()
  await btn('Keep editing').click()
  const exact = await output('Race')
  assert.equal(
    exact,
    readFileSync('examples/Race.timed.srt', 'utf8').replace('03,120', '02,000').replace('03,200', '02,000'),
  )
  await home.click()
  await noMedia()
  console.log(
    'PASS: empty desk, both drop orders, size gate, recovery, guarded home and unassisted same-name Race import.',
  )

  await choose(pair('Mars').reverse())
  await btn('Open in editor').click()
  await btn('Touchdown').waitFor()
  await p.evaluate(() => document.fonts.ready)
  assert.equal(await text('.pick-instruction'), 'Select the first word of the reveal.')
  const hint = await q('.pick-instruction').boundingBox()
  const words = await q('.words').boundingBox()
  const distance = words.y - (hint.y + hint.height)
  assert.ok(distance >= 0 && distance < 16, 'Place the instruction immediately above the words')
  assert.equal(await q('.word.example,.intro').count(), 0)
  await btn('Touchdown').click()
  assert.equal(await q('.word.selected').count(), 2)
  assert.equal((await q('.words').boundingBox()).y, words.y)
  assert.match(await text('.prompt'), /second/)
  await key('Space')
  await q('.retry').waitFor()
  await p.keyboard.down('Space')
  await p.waitForFunction(() => {
    const v = document.querySelector('video')
    return !v.paused && !v.seeking && v.currentTime >= 4.12
  })
  const setup = '17 meters. Standing by for touchdown.'
  assert.equal(await text('.subtitle'), setup)
  await p.waitForFunction(() => document.querySelector('video').currentTime >= 5.79, null, { polling: 7 })
  await p.keyboard.up('Space')
  await q('.check-timing').waitFor()
  assert.match(await text('.check-timing'), /Check timing/)
  assert.doesNotMatch(await text('.primary-time'), /Suggested/)
  assert.equal(await q('.timing-offset').count(), 0)
  assert.equal(await q('.gap select').inputValue(), '0')
  const mark = await text('.original-time strong')
  const time = () => q('.wave').getAttribute('aria-valuenow')
  const original = await time()
  assert.ok(Number(original) >= 5790)
  await enter('.primary-time button', '5.20')
  await q('.original-time').click()
  assert.equal(await time(), original)
  await enter('.primary-time button', '5.20')
  await key('ArrowRight')
  assert.equal(await time(), '5240')
  await key('ArrowLeft')
  assert.equal(await time(), '5200')
  assert.equal(await text('.original-time strong'), mark)
  await btn('Apply split').click()
  await enter('button.clock', '4.12')
  assert.equal(await text('.subtitle'), setup)
  await btn('Original').click()
  assert.match(await text('.subtitle'), /confirmed/)
  await btn('Edited').click()
  assert.equal(await text('.subtitle'), setup)
  await key('Control+z')
  assert.match(await text('.subtitle'), /confirmed/)
  await key('Control+Shift+z')
  assert.equal(await text('.subtitle'), setup)
  assert.equal(await output('Mars'), readFileSync('examples/Mars.timed.srt', 'utf8'))
  await home.click()
  await noMedia()
  await drop(pair('Mars'))
  await btn('Open in editor').click()
  await btn('Touchdown').click()
  await enter('button.clock', '4.12')
  await btn('Use this frame').click()
  await home.click()
  await btn('Discard and leave').click()
  await noMedia()
  await btn('Mars landing 12 s').click()
  await q('.intro').waitFor()
  assert.doesNotMatch(await text('body'), /Touchdown confirmed!/)
  assert.deepEqual(issues, [])
  console.log(
    'PASS: external Mars, tap retry, distant mark, manual recovery, restore, step, undo, compare, export, explicit sample.',
  )
} finally {
  await browser.close()
}
