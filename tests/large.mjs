import { scratch } from './scratch.mjs'
// Optional storage and seeking check. Use a local stream copy of the Mars
// excerpt repeated 1,000 times as described in notes/verification.md.
import { chromium } from 'playwright-core'
import { readFileSync, statSync, writeFileSync, mkdirSync } from 'node:fs'
import { resolve, join } from 'node:path'
import { pathToFileURL } from 'node:url'
import assert from 'node:assert/strict'

const movie = process.argv[2]
if (!movie || statSync(movie).size < 2 ** 32)
  throw Error('Pass the 4+ GiB fixture in notes/verification.md.')
const original = statSync(movie)
const out = scratch()
mkdirSync(out, { recursive: true })
const info = { bytes: original.size }
const browser = await chromium.launch({
  channel: 'chrome',
  headless: true,
  chromiumSandbox: true,
  args: ['--mute-audio'],
})
const p = await browser.newPage({
  acceptDownloads: true,
  viewport: { width: 1440, height: 900 },
  reducedMotion: 'reduce',
})
const issues = []
const btn = (name) => p.getByRole('button', { name, exact: true })
const q = (selector) => p.locator(selector)
const end = async (tag) => p.screenshot({ path: join(out, tag + '.png'), fullPage: true })
p.on('request', (r) => {
  if (/^https?:/.test(r.url())) issues.push(r.url())
})
p.on('pageerror', (e) => issues.push(e.message))
p.setDefaultTimeout(22000)
try {
  info.engine = browser.version()
  // Count JS requests for Blob ranges separately from the browser's native
  // playback buffers. No reads are intercepted, replaced or sped up.
  await p.addInitScript((size) => {
    document.addEventListener(
      'change',
      (e) => {
        if (e.target.files?.[0]?.size === size) window.testMovie = e.target.files[0]
      },
      true,
    )
    // A stream can span the entire file without delivering all of it.
    // Track the chunks that reach the reader, never the length of a view.
    const observations = (window.mediaReads = { chunks: 0, total: 0, largest: 0, lastByte: 0, whole: [] })
    const offsets = new WeakMap()
    function count(at, length) {
      observations.chunks++
      observations.total += length
      observations.largest = Math.max(observations.largest, length)
      observations.lastByte = Math.max(observations.lastByte, at + length)
    }
    const of = (blob) => (blob.size === size ? 0 : offsets.get(blob))
    const slice = Blob.prototype.slice
    Blob.prototype.slice = function (...args) {
      const output = slice.apply(this, args)
      const at = of(this)
      if (at != null) offsets.set(output, at + (args[0] < 0 ? this.size + args[0] : args[0] || 0))
      return output
    }
    const stream = Blob.prototype.stream
    Blob.prototype.stream = function (...args) {
      const result = stream.apply(this, args)
      const at = of(this)
      if (at != null) offsets.set(result, at)
      return result
    }
    const getReader = ReadableStream.prototype.getReader
    ReadableStream.prototype.getReader = function (...args) {
      const reader = getReader.apply(this, args)
      let at = offsets.get(this)
      if (at != null) {
        const read = reader.read.bind(reader)
        reader.read = async (...options) => {
          const result = await read(...options)
          if (result.value) {
            count(at, result.value.byteLength)
            at += result.value.byteLength
          }
          return result
        }
      }
      return reader
    }
    for (const name of ['arrayBuffer', 'bytes', 'text']) {
      const method = Blob.prototype[name]
      if (method)
        Blob.prototype[name] = function (...args) {
          const at = of(this)
          if (at != null) count(at, this.size)
          if (this.size === size) observations.whole.push(name)
          return method.apply(this, args)
        }
    }
    for (const name of ['readAsArrayBuffer', 'readAsBinaryString', 'readAsText', 'readAsDataURL']) {
      const method = FileReader.prototype[name]
      FileReader.prototype[name] = function (blob, ...args) {
        if (blob && of(blob) != null) count(of(blob), blob.size)
        if (blob?.size === size) observations.whole.push(name)
        return method.call(this, blob, ...args)
      }
    }
  }, original.size)
  await p.goto(pathToFileURL(resolve('portable/Wait for It.html')).href)
  await q('.start-desk').waitFor()
  const pending = p.waitForEvent('filechooser')
  await btn('Open files').click()
  await (await pending).setFiles(resolve(movie))
  await q('.pairing').waitFor()
  // Read just the container duration to allow for muxer-specific AAC priming.
  const duration = await p.evaluate(
    () =>
      new Promise((resolve, reject) => {
        const f = window.testMovie
        if (!f) return reject(new Error('No picker event'))
        const player = document.createElement('video')
        const url = URL.createObjectURL(f)
        player.preload = 'metadata'
        player.onloadedmetadata = () => {
          const t = player.duration
          player.removeAttribute('src')
          player.load()
          URL.revokeObjectURL(url)
          delete window.testMovie
          resolve(t)
        }
        player.onerror = () => reject(new Error('No metadata'))
        player.src = url
      }),
  )
  assert.ok(duration > 11900 && duration < 12000)
  info.duration = duration
  const base = Math.round(duration * 1000) - 11920,
    target = base + 5200
  const stamp = (ms) => new Date(ms).toISOString().slice(11, 23).replace('.', ',')
  const label = '17 meters. Standing by for touchdown.',
    answer = 'Touchdown confirmed!'
  const input =
    [
      '1\n00:00:00,720 --> 00:00:03,400\n[mission control]',
      '2\n' + stamp(base + 720) + ' --> ' + stamp(base + 6760) + '\n' + label + '\n' + answer,
      '3\n' + stamp(base + 6760) + ' --> ' + stamp(base + 9640) + '\n[cheering]',
    ].join('\n\n') + '\n'
  const sub = join(out, 'Long.srt')
  writeFileSync(sub, input)
  await q('input[aria-label="Choose subtitles"]').setInputFiles(sub)
  await end('pair')
  const t0 = performance.now()
  await btn('Open in editor').click()
  await q('.screen').waitFor()
  await p.waitForFunction(() => document.querySelector('video').readyState >= 2)
  info.openMs = Math.round(performance.now() - t0)
  const t1 = performance.now()
  await btn('Next caption').click()
  await p.waitForFunction(
    (t) => {
      const v = document.querySelector('video')
      return !v.seeking && v.readyState >= 2 && Math.abs(v.currentTime - t) < 0.02
    },
    (base + 720) / 1000,
  )
  info.seekMs = Math.round(performance.now() - t1)
  console.log(info)
  await btn('Touchdown').click()
  assert.match(await q('.prompt').innerText(), /second/)
  await end('armed')
  const wait = (ms) =>
    p.waitForFunction(
      (ms) => {
        const v = document.querySelector('video')
        return !v.seeking && !v.paused && v.currentTime * 1000 >= ms
      },
      ms,
      { polling: 6 },
    )
  await p.keyboard.down('Space')
  await wait(base + 2700)
  assert.equal(await q('.subtitle').innerText(), label)
  await wait(target + 184)
  await p.keyboard.up('Space')
  await q('.review-panel').waitFor()
  await p.waitForFunction(() => !document.querySelector('.primary-time').innerText.includes('Checking'))
  info.marking = (await q('.mark-details').innerText()).replace(/\s+/g, ' ')
  console.log(info.marking)
  await end('review')
  const cut = Number(await q('.wave').getAttribute('aria-valuenow'))
  assert.match(info.marking, /Suggested/)
  assert.ok(Math.abs(cut - target) <= 1, JSON.stringify({ cut, target }))
  info.cut = cut
  await p.waitForFunction(() =>
    document.querySelector('.preview-status')?.innerText.includes('Playing the proposed edit'),
  )
  await wait(target - 550)
  assert.equal(await q('.subtitle').innerText(), label)
  await wait(target + 200)
  assert.equal(await q('.subtitle').innerText(), answer)
  // At the narrowest side-by-side layout a long timecode and the new
  // restore action must not move the arrow under a repeated click.
  await p.setViewportSize({ width: 861, height: 700 })
  const earlier = btn('Move earlier')
  const box = await earlier.boundingBox()
  for (let frame = 1; frame <= 2; frame++) {
    await p.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
    await p.waitForTimeout(170)
    const pos = await earlier.boundingBox()
    assert.ok(Math.abs(pos.x - box.x) < 1 && Math.abs(pos.y - box.y) < 1)
    assert.ok(Math.abs(Number(await q('.wave').getAttribute('aria-valuenow')) - (cut - frame * 40)) <= 1)
  }
  await q('.use-suggestion').click()
  assert.equal(Number(await q('.wave').getAttribute('aria-valuenow')), cut)
  await p.setViewportSize({ width: 1440, height: 900 })
  await btn('Apply split').click()
  await q('.applied-panel').waitFor()
  const save = p.waitForEvent('download')
  await btn('Export SRT').click()
  const file = await save
  assert.equal(file.suggestedFilename(), 'Long.timed.srt')
  const path = join(out, file.suggestedFilename())
  await file.saveAs(path)
  const expected = input
    .replace(
      stamp(base + 6760) + '\n' + label + '\n' + answer,
      stamp(cut) + '\n' + label + '\n\n3\n' + stamp(cut) + ' --> ' + stamp(base + 6760) + '\n' + answer,
    )
    .replace('\n3\n' + stamp(base + 6760) + ' -->', '\n4\n' + stamp(base + 6760) + ' -->')
  assert.equal(readFileSync(path, 'utf8'), expected)
  assert.equal(readFileSync(sub, 'utf8'), input)
  assert.equal(statSync(movie).size, original.size)
  assert.equal(statSync(movie).mtimeMs, original.mtimeMs)
  await end('export')
  info.jsReads = await p.evaluate(() => window.mediaReads)
  console.log(info.jsReads)
  assert.deepEqual(info.jsReads.whole, [])
  assert.ok(info.jsReads.chunks > 0 && info.jsReads.lastByte > 2 ** 32)
  assert.ok(info.jsReads.total < original.size / 8)
  assert.deepEqual(issues, [])
  console.log('PASS: late seek beyond 4 GiB, hold, audio suggestion, replay, exact SRT, local range reads.')
} catch (e) {
  await end('failure').catch(() => {})
  console.error(e, issues)
  process.exitCode = 1
} finally {
  await browser.close()
  writeFileSync(
    join(out, 'report.json'),
    JSON.stringify({ ...info, issues, pass: !process.exitCode }, null, 2) + '\n',
  )
}
