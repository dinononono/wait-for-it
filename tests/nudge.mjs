// Repeat the physical click, rather than asking automation to find a moving button.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { chromium } from 'playwright-core'
const browser = await chromium.launch({
  channel: 'chrome',
  headless: true,
  chromiumSandbox: true,
  args: ['--mute-audio'],
})
const origin = process.env.TEST_URL || pathToFileURL(resolve('portable/Wait for It.html')).href
try {
  for (const [width, height, release] of [
    [1366, 768, 3.73],
    [1280, 720, 3.73],
    [1440, 900, 3.73],
    [1366, 768, 3.36],
    [900, 700, 4.13],
    [320, 568, 3.73],
    [393, 750, 3.36],
    [393, 750, 4.13],
  ]) {
    const touch = width <= 860
    const late = release > 3.65
    const p = await browser.newPage({ viewport: { width, height }, hasTouch: touch, acceptDownloads: true })
    p.setDefaultTimeout(9000)
    const button = (name) => p.getByRole('button', { name, exact: true })
    const wave = p.locator('.wave')
    const cut = async () => Number(await wave.getAttribute('aria-valuenow'))
    await p.goto(origin)
    await p.locator('input[multiple]').setInputFiles(['public/samples/Race.mp4', 'public/samples/Race.srt'])
    await button('Open in editor').click()
    await button('BLUE!').click()
    await p.keyboard.down('Space')
    await p.waitForFunction(
      (t) => {
        const v = document.querySelector('video')
        return !v.paused && !v.seeking && v.currentTime >= t
      },
      release,
      { polling: 8 },
    )
    await p.keyboard.up('Space')
    await p.locator(late ? '.check-timing' : '.timing-offset').waitFor()
    if (late) assert.match(await p.locator('.check-timing').innerText(), /No clear pause/)
    else assert.equal(await cut(), 3200)
    if (release > 4.1) await p.locator('.warning').waitFor()
    await p.evaluate(() => document.fonts.ready)
    // An unreserved note can also shorten the document, moving the buttons
    // under a finger even when the waveform itself is above the note.
    if (touch) await p.evaluate(() => window.scrollTo(0, document.body.scrollHeight))
    const back = button('Move earlier')
    const start = await back.boundingBox()
    const graph = await wave.boundingBox()
    const click = async () => {
      const x = start.x + start.width / 2,
        y = start.y + start.height / 2
      if (touch) await p.touchscreen.tap(x, y)
      else await p.mouse.click(x, y)
      await p.waitForTimeout(175)
      return cut()
    }
    const initial = await cut(),
      one = await click(),
      two = await click()
    console.log(width, height, late ? 'manual' : 'suggested', initial, one, two)
    assert.ok(initial > one && initial - one <= 40)
    assert.equal(two, one - 40, 'Second click must move the cut one more frame earlier')
    for (const [el, before] of [
      [back, start],
      [wave, graph],
    ]) {
      const after = await el.boundingBox()
      for (const prop of ['x', 'y', 'width', 'height'])
        assert.ok(Math.abs(before[prop] - after[prop]) < 1, 'Moved ' + prop)
    }
    await button('Apply split').click()
    const download = p.waitForEvent('download')
    await button('Export SRT').click()
    const file = await download
    assert.equal(file.suggestedFilename(), 'Race.timed.srt')
    const stamp = '00:00:0' + (two / 1000).toFixed(3).replace('.', ',')
    assert.equal(
      readFileSync(await file.path(), 'utf8'),
      [
        '1',
        '00:00:00,800 --> ' + stamp,
        'And the winner is…',
        '',
        '2',
        stamp + ' --> 00:00:04,800',
        'BLUE!',
        '',
      ].join('\n'),
    )
    await p.close()
  }
} finally {
  await browser.close()
}
