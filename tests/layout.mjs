import { scratch } from './scratch.mjs'
import { chromium } from 'playwright-core'
import { resolve, join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { mkdirSync, writeFileSync } from 'node:fs'
const out = scratch()
mkdirSync(out, { recursive: true })
const browser = await chromium.launch({
  channel: 'chrome',
  headless: true,
  chromiumSandbox: true,
  args: ['--mute-audio'],
})
const origin = process.env.TEST_URL || pathToFileURL(resolve('portable/Wait for It.html')).href
const ctx = await browser.newContext({
  viewport: { width: 1440, height: 900 },
  acceptDownloads: true,
  hasTouch: true,
})
const p = await ctx.newPage()
p.setDefaultTimeout(12000)
const audit = []
const errors = []
const blockers = []
p.on('pageerror', (e) => errors.push(e.message))
const btn = (name) => p.getByRole('button', { name, exact: true })
const sizes = [
  [1440, 900],
  [1920, 1080],
  [1366, 768],
  [1280, 720],
  [1024, 768],
  [900, 700],
  [820, 1180],
  [393, 852],
  [320, 568],
]
async function check(phase, all = true) {
  for (const [width, height] of all ? sizes : [sizes[0], sizes[7]]) {
    await p.setViewportSize({ width, height })
    await p.waitForTimeout(90)
    const m = await p.evaluate(() => {
      const get = (s) => document.querySelector(s)?.getBoundingClientRect()
      const panel = get('.edit-panel')
      const clipped = Array.from(
        document.querySelectorAll(
          '.words,.review-heading h2,.instruction,.hold-prompt,.keycap,.split-entries,.mark-details,.intro .selection-text,.cue-nav,.sample-tabs,.file-flow,.masthead nav,.commit,.result-line,.start-samples,.start-header,.start-copy p,.pair-heading,.start-files,.start-files .file-name,.timing-offset,.pick-instruction,.review-note',
        ),
      )
        .filter(
          (e) =>
            (e.scrollWidth > e.clientWidth + 2 && e.clientWidth) ||
            (e.scrollHeight > e.clientHeight + 3 && e.clientHeight),
        )
        .map((e) => [e.className, e.scrollWidth - e.clientWidth, e.scrollHeight - e.clientHeight])
      const collision = (a, b) => a && b && a.bottom > b.top + 6
      const key = get('.keycap')
      const nav = get('.masthead nav')
      const brand = get('.brand')
      const tabs = get('.sample-tabs')
      const screen = get('.screen')
      return {
        w: document.body.scrollWidth,
        h: document.body.scrollHeight,
        cutoff: panel?.bottom,
        clipped,
        overlap:
          (brand && brand.right > nav.left + 1) ||
          (tabs && tabs.bottom > screen.top) ||
          collision(get('.hold-prompt'), key) ||
          collision(get('.edit-panel'), get('footer')),
        ky: key?.y,
        video: screen?.width,
      }
    })
    if (
      (width > 860 && m.h > height + 1) ||
      m.w > width + 1 ||
      m.clipped.length ||
      m.overlap ||
      (width > 860 && m.cutoff > height)
    )
      blockers.push({ phase, width, ...m })
    if ([1440, 1280, 900, 820, 393, 320].includes(width))
      await p.screenshot({ path: join(out, phase + '-' + width + '.png'), fullPage: true })
    if (width === 1440) {
      const a = await p.evaluate(async () =>
        (
          await window.axe.run({
            runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'best-practice'] },
          })
        ).violations.map((v) => [
          v.id,
          v.nodes.map((n) => n.target),
          v.nodes[0]?.failureSummary?.slice(0, 230),
        ]),
      )
      audit.push({ phase, a })
    }
  }
  await p.setViewportSize({ width: 1440, height: 900 })
}
try {
  await p.goto(origin)
  await p.waitForSelector('.start-desk')
  await p.addScriptTag({ path: 'node_modules/axe-core/axe.min.js' })
  await p.evaluate(() => document.fonts.ready)
  await p.waitForTimeout(600)
  await check('empty')
  await p.locator('input[multiple]').setInputFiles(['public/samples/Mars.srt', 'public/samples/Mars.mp4'])
  await check('paired')
  await btn('Open in editor').tap()
  await btn('Touchdown').waitFor()
  await check('import')
  await btn('Wait for It. Back to start').tap()
  await btn('Race 5 s').tap()
  await p.waitForSelector('.intro')
  await check('intro')
  await btn('Skip to edit').click()
  await check('browse')
  await btn('BLUE!').tap()
  await check('armed')
  await p.keyboard.down('Space')
  await p.waitForSelector('.holding')
  await p.waitForTimeout(90)
  // Hold on a displayed frame just for layout captures without changing the editor.
  await p.evaluate(() => {
    document.querySelector('video').playbackRate = 0.25
  })
  await check('holding')
  await p.keyboard.press('Escape')
  await p.keyboard.up('Space')
  await p.evaluate(() => {
    document.querySelector('video').playbackRate = 1
  })
  await p.waitForSelector('.armed')
  await btn('Use this frame').click()
  await check('review')
  // Taking the problem still as a visual mark keeps it intact and offers
  // an explicit path to the practice frame. Don't silently replace the mark.
  await p.waitForFunction(() => document.querySelector('.check-timing')?.innerText.includes('Blue crosses'))
  if (!(await p.locator('.primary-time').innerText()).includes('2.00 s')) throw Error('Visual mark changed')
  await p.locator('.check-timing .action-link').tap()
  if (!(await p.locator('.primary-time').innerText()).includes('3.20 s')) throw Error('Reference not used')
  if (!(await p.locator('.original-time').innerText()).includes('2.00 s')) throw Error('Original mark lost')
  await btn('Apply split').click()
  await check('applied')
  await btn('Open files').tap()
  await check('dialog', false)
  await btn('Close').tap()
  await btn('All captions').tap()
  await check('list', false)
  await btn('Close').tap()
  await btn('Keyboard shortcuts').tap()
  await check('help', false)
  await btn('Close').tap()
  await btn('Mars landing').tap()
  await check('confirm', false)
  await btn('Discard and open').tap()
  await p.waitForSelector('.intro')
  await check('mars-intro')
  await btn('Skip to edit').tap()
  await check('mars-browse')
  await btn('Touchdown').tap()
  await check('mars-armed')
  await btn('Mute').tap()
  await check('mars-muted')
  await btn('Use 5.20 s').tap()
  await check('mars-review')
  await btn('Apply split').tap()
  await check('mars-result')
} catch (e) {
  console.error(e.message.slice(0, 280))
  errors.push(e.message)
} finally {
  await browser.close()
  writeFileSync(join(out, 'report.json'), JSON.stringify({ audit, blockers, errors }, null, 2))
  console.log(
    'audit',
    audit.map((a) => [a.phase, a.a.map((x) => x[0])]),
  )
  console.log('overflow', JSON.stringify(blockers).slice(0, 1300))
  if (errors.length || blockers.length || audit.some((x) => x.a.length)) process.exitCode = 1
}
