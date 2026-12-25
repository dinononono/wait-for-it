import { chromium } from 'playwright-core'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'

const browser = await chromium.launch({
  channel: 'chrome',
  headless: true,
  chromiumSandbox: true,
  args: ['--mute-audio'],
})
try {
  const p = await browser.newPage({ viewport: { width: 1280, height: 800 }, acceptDownloads: true })
  p.setDefaultTimeout(7000)
  const errors = []
  const external = []
  p.on('pageerror', (err) => errors.push(err.message))
  p.on('request', (r) => {
    if (r.url().startsWith('https:') || r.url().startsWith('http:')) external.push(r.url())
  })
  const sel = (s) => p.locator(s)
  const btn = (name) => p.getByRole('button', { name, exact: true })
  const wait = (s) => p.waitForSelector(s)
  const key = (s) => p.keyboard.press(s)
  const drop = (s, files) => sel(s).drop({ files })
  const video = {
    name: '私有 test.mp4',
    mimeType: 'video/mp4',
    buffer: readFileSync('public/samples/Race.mp4'),
  }
  const text = {
    name: '試字幕.SRT',
    mimeType: 'video/x-subrip',
    buffer: Buffer.from('1\n00:00:00,800 --> 00:00:04,800\n<i>Wait…“BLUE!”</i>\n'),
  }
  const bad = { name: 'bad.mp4', mimeType: 'video/mp4', buffer: Buffer.from('Not a movie') }
  await p.goto(process.env.TEST_URL || pathToFileURL(resolve('portable/Wait for It.html')).href)
  await btn('Race 5 s').click()
  await wait('.intro')
  await drop('.screen', [video])
  await wait('dialog.open-dialog')
  assert.equal(await btn('Open in editor').isEnabled(), false)
  await drop('.dialog-copy', [text])
  const selected = await sel('dialog').textContent()
  for (const file of [video, text]) assert.ok(selected.includes(file.name))
  assert.equal(await sel('dialog .error').count(), 0)
  await btn('Open in editor').click()
  await sel('.open-dialog').waitFor({ state: 'hidden' })
  await btn('“BLUE!”').waitFor()
  assert.equal(await sel('.filename span').textContent(), video.name)
  console.log('Video, then SRT dropped on instructions retained both local files.')
  await btn('Mute').click()
  assert.equal(await sel('video').evaluate((el) => el.muted), true)
  await btn('Unmute').click()
  await btn('Fullscreen').click()
  await wait('.player.expanded')
  await btn('Exit fullscreen').click()
  await sel('.player.expanded').waitFor({ state: 'hidden' })
  await sel('button.clock').click()
  await sel('input.time-entry').fill('2.50')
  await key('Enter')
  await btn('Wait…').click()
  await btn('Use this frame').click()
  await btn('Apply timing').waitFor()
  await key('e')
  await wait('dialog.wording-dialog')
  const box = sel('textarea').last()
  await box.fill('A draft that must survive a drop')
  await drop('dialog header', [bad, text])
  assert.equal(await box.inputValue(), 'A draft that must survive a drop')
  await sel('dialog header').evaluate((el) => {
    const dataTransfer = new DataTransfer()
    dataTransfer.setData('text/plain', 'text')
    el.dispatchEvent(new DragEvent('drop', { dataTransfer, bubbles: true, cancelable: true }))
  })
  assert.equal(await box.inputValue(), 'A draft that must survive a drop')
  await key('Escape')
  await btn('Apply timing').click()
  await wait('.applied-panel')
  assert.equal(await sel('.split-entry').count(), 1)
  await key('r')
  await btn('Update edit').waitFor()
  await key('ArrowLeft')
  await btn('Update edit').click()
  assert.equal(await sel('.split-entry').count(), 1)
  await key('Control+z')
  assert.equal(await sel('.split-entry').count(), 1)
  await drop('.screen', [bad, text])
  await btn('Open in editor').click()
  await btn('Discard and open').click()
  await wait('dialog .error')
  assert.match(await sel('dialog .error').innerText(), /can’t play/)
  await key('Escape')
  await wait('.applied-panel')
  assert.equal(await sel('.filename span').textContent(), video.name)
  const download = p.waitForEvent('download')
  await btn('Export SRT').click()
  const result = await download
  assert.equal(
    readFileSync(await result.path(), 'utf8'),
    '1\n00:00:02,500 --> 00:00:04,800\n<i>Wait…“BLUE!”</i>\n',
  )
  console.log('Full-cue delay kept wording and formatting. A broken video left the unsaved edit intact.')
  await drop('.page', [text])
  assert.equal(await sel('dialog .reuse input').isChecked(), true)
  await drop('dialog h2', [video])
  await btn('Open in editor').click()
  await btn('“BLUE!”').waitFor()
  await btn('“BLUE!”').click()
  assert.equal(await sel('.word.selected').count(), 1)
  await key('Escape')
  await drop('.screen', [video, text])
  await btn('Open in editor').click()
  await btn('“BLUE!”').waitFor()
  assert.equal(await sel('.filename span').textContent(), video.name)
  assert.deepEqual(errors, [])
  if (!process.env.TEST_URL) assert.deepEqual(external, [])
  console.log(
    'Subtitle first, simultaneous files, punctuation, draft protection and offline privacy passed.',
  )
} finally {
  await browser.close()
}
