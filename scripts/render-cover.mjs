// Use the original race artwork and the same optical font settings as the editor.
import { chromium } from 'playwright-core'
import { resolve } from 'node:path'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'

const dir = process.argv[2] || 'test-results/covers'
mkdirSync(dir, { recursive: true })
const font = (name, src, style = 'normal') =>
  '@font-face{font-family:' +
  name +
  ';font-style:' +
  style +
  ';font-weight:100 900;src:url(data:font/woff2;base64,' +
  readFileSync('node_modules/@fontsource-variable/' + src, 'base64') +
  ')}'
const browser = await chromium.launch({ channel: 'chrome', headless: true, chromiumSandbox: true })
try {
  const p = await browser.newPage()
  await p.setContent(
    '<style>' +
      font('Inter', 'inter/files/inter-latin-standard-normal.woff2') +
      font('News', 'newsreader/files/newsreader-latin-standard-normal.woff2') +
      font('News', 'newsreader/files/newsreader-latin-standard-italic.woff2', 'italic') +
      '</style><canvas width="1500" height="1000"></canvas>',
  )
  await p.addScriptTag({ path: 'scripts/animation.js' })
  await p.evaluate(async () =>
    Promise.all(
      ['550 100px Inter', '500 100px News', 'italic 675 230px News'].map((f) => document.fonts.load(f)),
    ),
  )
  for (const [name, w, h, mode] of [
    ['devpost', 1500, 1000, 0],
    ['dark', 1500, 1000, 1],
    ['strip', 1500, 1000, 2],
    ['split', 1500, 1000, 3],
    ['video', 1920, 1080, 0],
    ['wide', 1920, 1080, 1],
    ['split-wide', 1920, 1080, 3],
  ]) {
    const bytes = await p.evaluate(
      ([w, h, mode]) => {
        canvas.width = w
        canvas.height = h
        const ratio = w / h
        const landscape = ratio > 1.6
        const title = 'Wait for It.'
        const setup = 'And the winner is…'
        const line = (x, y, h, tile) => {
          rect(x, y, tile * 2, h, '#08090a')
          for (let j = 0; j * tile < h; j++)
            rect(x + tile * (j % 2), y + tile * j, tile, Math.min(h - tile * j, tile), paper)
        }
        const track = (y, h) => {
          rect(
            0,
            y,
            w,
            h,
            gradient(0, y, w, y + h, [
              [0, '#070f2b'],
              [1, '#03091f'],
            ]),
          )
          line(Math.round(w * 0.87), y, h, Math.round(w / 39))
        }
        const racers = (w, y1, y2, scale, x) => {
          ctx.save()
          ctx.translate(x, y1)
          ctx.scale(scale, scale)
          racer(0, 0, false, 2.1)
          racer(-18, (y2 - y1) / scale, true, 2.1)
          ctx.restore()
        }
        if (mode === 0) {
          rect(0, 0, w, h, paper)
          const cut = Math.round(h * 0.35)
          type(title, w * 0.49, cut * 0.747, landscape ? 238 : 220, 675, ink, 'center', 'Italic', -0.045)
          track(cut, h - cut)
          racers(w, cut + h * 0.155, cut + h * 0.36, landscape ? 0.91 : 0.83, w * 0.706)
          type(setup, w * 0.484, h * 0.92, landscape ? 95 : 87, 680, 'white', 'center', 'Inter', -0.032)
        } else if (mode === 1) {
          track(0, h)
          type(title, w * 0.434, h * 0.291, landscape ? 257 : 225, 675, paper, 'center', 'Italic', -0.045)
          racers(w, h * 0.45, h * 0.685, landscape ? 1.02 : 0.94, w * 0.72)
          type(setup, w * 0.434, h * 0.91, landscape ? 88 : 78, 665, 'white', 'center', 'Inter', -0.025)
        } else if (mode === 2) {
          rect(0, 0, w, h, paper)
          type(title, w * 0.49, 254, 242, 675, ink, 'center', 'Italic', -0.045)
          track(335, 484)
          racers(w, 475, 680, 0.815, 1100)
          type('Subtitles without spoilers.', w * 0.5, 935, 65, 515, ink, 'center', 'Inter', -0.035)
        } else {
          rect(0, 0, w, h, paper)
          type(title, w * 0.49, h * 0.241, landscape ? 218 : 185, 675, ink, 'center', 'Italic', -0.043)
          type(
            'Subtitles without spoilers.',
            w * 0.5,
            h * 0.347,
            landscape ? 68 : 64,
            505,
            ink,
            'center',
            'Inter',
            -0.033,
          )
          track(h * 0.435, h * 0.565)
          racers(w, h * 0.597, h * 0.773, 0.7, w * 0.708)
          type(setup, w * 0.47, h * 0.945, 68, 680, 'white', 'center', 'Inter', -0.03)
        }
        return canvas.toDataURL('image/png').split(',')[1]
      },
      [w, h, mode],
    )
    writeFileSync(resolve(dir, name + '.png'), Buffer.from(bytes, 'base64'))
  }
} finally {
  await browser.close()
}
