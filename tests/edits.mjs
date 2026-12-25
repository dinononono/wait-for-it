import { scratch } from './scratch.mjs'
import { chromium } from 'playwright-core'
import { mkdirSync, readFileSync } from 'node:fs'
import { resolve, join } from 'node:path'
import { pathToFileURL } from 'node:url'
import assert from 'node:assert/strict'
const fixtures = process.env.FIXTURES || 'test-results/fixtures'
const path = scratch()
mkdirSync(path, { recursive: true })
const browser = await chromium.launch({
  channel: 'chrome',
  headless: true,
  chromiumSandbox: true,
  args: ['--mute-audio'],
})
const p = await browser.newPage({ viewport: { width: 1280, height: 720 }, acceptDownloads: true })
const notices = []
p.on('pageerror', (err) => notices.push(err.message))
p.setDefaultTimeout(6000)
const el = (s) => p.locator(s)
const btn = (name) => p.getByRole('button', { name, exact: true })
const key = (k) => p.keyboard.press(k)
const wait = (s) => p.waitForSelector(s)
const text = async (s) => (await el(s).first().innerText()).trim().replace(/\s+/g, ' ')
const shot = async (name) => {
  await p.waitForTimeout(240)
  await p.screenshot({ path: join(path, name + '.png'), fullPage: true })
}
async function exportAs(name) {
  const downloaded = p.waitForEvent('download')
  await btn('Export SRT').click()
  const file = await downloaded
  const dest = join(path, name + '.srt')
  await file.saveAs(dest)
  return readFileSync(dest, 'utf8')
}
async function enter(selector, value) {
  await el(selector).click()
  await el('input.time-entry').fill(value)
  await key('Enter')
}
async function sizes(phase) {
  const problems = []
  for (const [width, height] of [
    [1440, 900],
    [1280, 720],
    [900, 700],
    [820, 1024],
    [393, 852],
    [320, 568],
  ]) {
    await p.setViewportSize({ width, height })
    await p.waitForTimeout(120)
    const problem = await p.evaluate(() => {
      const b = (s) => document.querySelector(s)?.getBoundingClientRect()
      const problems = []
      for (const s of [
        '.cue-info',
        '.cue-nav',
        '.timecode',
        '.mark-details',
        '.read-row',
        '.primary-time',
        '.original-time',
        '.commit',
        '.transport',
        '.applied-info',
        '.masthead',
        '.result-line',
        '.dialog-inner',
      ]) {
        const el = document.querySelector(s)
        if (!el) continue
        if (el.scrollWidth > el.clientWidth + 3 || b(s).right > innerWidth + 1)
          problems.push([s, el.scrollWidth - el.clientWidth, Math.round(b(s).right - innerWidth)])
      }
      if (document.body.scrollWidth > innerWidth) problems.push('screen')
      if (
        b('.cue-nav') &&
        b('.timecode').bottom > b('.cue-nav').top + 2 &&
        b('.timecode').right > b('.cue-nav').left
      )
        problems.push('cue-overlap')
      if (b('.review-heading') && b('.commit').bottom > b('.edit-panel').bottom + 3)
        problems.push('commit-overflow')
      return problems
    })
    if (problem.length) problems.push([width, problem])
    if ([1280, 900, 393, 320].includes(width)) await shot(phase + '-' + width)
  }
  await p.setViewportSize({ width: 1280, height: 720 })
  return problems
}
const issues = {}
try {
  await p.goto(process.env.TEST_URL || pathToFileURL(resolve('portable/Wait for It.html')).href)
  await btn('Race 5 s').click()
  await wait('.intro')
  await p.evaluate(() => document.fonts.ready)
  await btn('Play original').click()
  await p.waitForFunction(() => {
    const v = document.querySelector('video')
    return !v.paused && !v.seeking && v.currentTime >= 0.15 && v.currentTime <= 0.75
  })
  await btn('Pause').click()
  await enter('button.clock', '00:00:01,639')
  assert.equal(await el('video').evaluate((v) => v.currentTime), 1.639)
  await btn('BLUE!').click()
  await btn('Use this frame').click()
  await wait('.warning')
  assert.match(await text('.warning'), /characters/)
  issues.risk = await sizes('risk')
  await btn('Edit wording').click()
  await wait('.wording-dialog')
  await p.addScriptTag({ path: 'node_modules/axe-core/axe.min.js' })
  const issuesAxe = await p.evaluate(async () =>
    (
      await window.axe.run({
        runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'best-practice'] },
      })
    ).violations.map((v) => [v.id, v.nodes[0]?.target]),
  )
  console.log('Wording dialog axe:', issuesAxe)
  issues.wording = await sizes('wording')
  await el('textarea').first().fill('Winner…')
  await el('textarea').last().fill('<i>')
  await btn('Update preview').click()
  await wait('dialog .error')
  await el('textarea').last().fill('Blue!')
  await btn('Update preview').click()
  await wait('.check-timing')
  assert.match(await text('.subtitle'), /Blue!/)
  await enter('.primary-time button', '5.20')
  assert.equal(await el('.primary-time input').count(), 1)
  await key('Escape')
  assert.equal(await el('.review-panel').count(), 1)
  await enter('.primary-time button', '3.193')
  await p.waitForFunction(() => !document.querySelector('video').seeking)
  assert.match(await text('.primary-time'), /3.193/)
  await p.keyboard.press('e')
  await wait('dialog textarea')
  await btn('Reset wording').click()
  await key('Escape')
  await btn('Apply split').click()
  await el('.split-entry .jump').first().click()
  assert.equal(await text('.subtitle'), 'Winner…')
  await btn('Original').click()
  assert.equal(await text('.subtitle'), 'And the winner is… BLUE!')
  await btn('Edited').click()
  const file = await exportAs('edited')
  assert.match(file, /00:00:00,800 --> 00:00:03,113\nWinner…\n\n2\n00:00:03,193 --> 00:00:04,800\nBlue!/)
  await key('Control+z')
  await wait('.browse')
  assert.equal(await text('.subtitle'), 'And the winner is… BLUE!')
  await key('Control+Shift+z')
  assert.equal(await exportAs('again'), file)
  await key('r')
  assert.match(await text('.primary-time'), /3.193/)
  await enter('.primary-time button', '3.200')
  await key('e')
  await wait('dialog textarea')
  assert.equal(await el('textarea').first().inputValue(), 'Winner…')
  assert.equal(await el('textarea').last().inputValue(), 'Blue!')
  await el('textarea').last().fill('<b>BLUE!</b>')
  await btn('Update preview').click()
  await btn('Update edit').click()
  const update = await exportAs('revision')
  assert.equal(
    update,
    file.replace('03,113', '03,120').replace('03,193', '03,200').replace('Blue!', '<b>BLUE!</b>'),
  )
  await key('Control+z')
  assert.equal(await exportAs('prior'), file)
  await key('Control+Shift+z')
  assert.equal(await exportAs('restored'), update)
  console.log(
    'PASS: play from start, exact input, wording validation, preview, compare, revision, undo and redo',
  )
  await btn('Open files').click()
  await el('input[type=file]').first().setInputFiles(join(fixtures, 'long.mp4'))
  await el('input[type=file]').last().setInputFiles(join(fixtures, 'long.srt'))
  await btn('Open in editor').click()
  await wait('.cue-nav')
  await el('.count').click()
  await el('input[type=search]').fill('really')
  await el('.cue-row').first().click()
  await p.waitForFunction(() => {
    const v = document.querySelector('video')
    return v.currentTime > 3600 && !v.seeking
  })
  assert.match(await text('.count'), /4501/)
  assert.match(await text('.subtitle'), /Applause/)
  assert.match(await text('.words'), /worked/)
  issues.long = await sizes('long')
  await btn('worked.').click()
  await enter('button.clock', '1:00:04.158')
  await btn('Use this frame').click()
  await wait('.review-panel')
  await key('ArrowRight')
  assert.match(await text('.primary-time'), /01:00:04.16 s/)
  issues.longReview = await sizes('longReview')
  await btn('Apply split').click()
  issues.longApplied = await sizes('longApplied')
  const large = await exportAs('long')
  assert.equal(large.split('\n\n').length, 4504)
  assert.match(
    large,
    /01:00:00,123 --> 01:00:04,160\nThis time it really\n\n4502\n01:00:00,123 --> 01:00:02,350\n\[Applause\]\n\n4503\n01:00:04,160 --> 01:00:07,987\nworked\./,
  )
  await key('r')
  await key('ArrowRight')
  await btn('Update edit').click()
  const later = await exportAs('long-adjusted')
  assert.equal(later, large.replaceAll('01:00:04,160', '01:00:04,200'))
  await key('Control+z')
  assert.equal(await exportAs('long-original-edit'), large)
  console.log(
    'PASS: search, equal-start cues, long media, precision stepping, reversible revision, full export',
  )
  assert.deepEqual(issuesAxe, [])
  assert.deepEqual(notices, [])
  assert.ok(!Object.values(issues).some((list) => list.length), 'Layout issues')
} catch (e) {
  console.error(e.message.slice(0, 350), e.stack?.split('\n').slice(-2), notices)
  await shot('failure')
  process.exitCode = 1
} finally {
  console.log('Layout', JSON.stringify(issues).slice(0, 900))
  await browser.close()
}
