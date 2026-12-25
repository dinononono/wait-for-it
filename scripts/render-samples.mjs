import { chromium } from 'playwright-core'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { spawn } from 'node:child_process'
import { once } from 'node:events'

const reuse = process.argv.includes('--reuse')
const folder = reuse ? 'test-results/rebuilt-samples' : process.argv[2]
if (!folder)
  throw new Error(
    'Pass --reuse to render with the bundled soundtracks, or pass a folder containing aligned WAVs.',
  )
const preview = process.argv.includes('--preview')
const groups = { Race: 125 }
const browser = await chromium.launch({ channel: 'chrome', headless: true, chromiumSandbox: true })
try {
  const page = await browser.newPage()
  const font = (name, src, style = 'normal') =>
    `@font-face{font-family:${name};font-style:${style};font-weight:100 900;src:url('data:font/woff2;base64,${readFileSync('node_modules/@fontsource-variable/' + src, 'base64')}')}`
  await page.setContent(`<style>
    ${font('Inter', 'inter/files/inter-latin-standard-normal.woff2')}
    ${font('News', 'newsreader/files/newsreader-latin-standard-normal.woff2')}
    ${font('News', 'newsreader/files/newsreader-latin-standard-italic.woff2', 'italic')}
  </style><canvas width="1920" height="1080"></canvas>`)
  await page.addScriptTag({ path: 'scripts/animation.js' })
  await page.evaluate(async () => {
    await Promise.all(
      ['500 32px Inter', '500 32px News', 'italic 500 32px News'].map((f) => document.fonts.load(f)),
    )
  })
  const get = async (name, n) =>
    Buffer.from(await page.evaluate(([a, b]) => window.drawFrame(a, b), [name, n]), 'base64')
  mkdirSync('public/samples', { recursive: true })
  if (reuse || preview) mkdirSync(folder, { recursive: true })
  for (const [name, frames] of Object.entries(groups)) {
    if (process.env.ONLY && process.env.ONLY !== name) continue
    if (preview) {
      for (const i of [0, 50, 79, 80, 95, 121]) {
        writeFileSync(resolve(folder, name + i + '.png'), await get(name, i))
      }
      continue
    }
    const input = reuse
      ? resolve('public/samples', name + '.mp4')
      : resolve(folder, name.toLowerCase() + '-aligned.wav')
    const output = reuse ? resolve(folder, name + '.mp4') : 'public/samples/' + name + '.mp4'
    const audioSettings = reuse ? ['-c:a', 'copy'] : ['-c:a', 'aac', '-ar', '48000', '-b:a', '160k']
    const encoder = spawn(
      process.env.FFMPEG || 'ffmpeg',
      [
        '-loglevel',
        'error',
        '-y',
        '-f',
        'image2pipe',
        '-framerate',
        '25',
        '-i',
        'pipe:0',
        '-i',
        input,
        '-map',
        '0:v:0',
        '-map',
        '1:a:0',
        '-vf',
        'scale=out_color_matrix=bt709,format=yuv420p',
        '-c:v',
        'libx264',
        '-crf',
        '15',
        '-g',
        '25',
        '-preset',
        'fast',
        '-colorspace',
        'bt709',
        '-color_trc',
        'bt709',
        '-color_primaries',
        'bt709',
        ...audioSettings,
        '-movflags',
        '+faststart',
        output,
      ],
      { stdio: ['pipe', 'inherit', 'inherit'] },
    )
    const end = once(encoder, 'exit')
    encoder.stdin.on('error', (error) => {
      if (error.code !== 'EPIPE') console.error(error.message)
    })
    for (let i = 0; i < frames; i++) {
      if (encoder.stdin.destroyed) break
      if (!encoder.stdin.write(await get(name, i))) await once(encoder.stdin, 'drain').catch(() => {})
      if (i % 50 === 0) console.log(name, i, '/', frames)
    }
    encoder.stdin.end()
    const [code] = await end
    if (code) throw new Error('Encoder exited with ' + code)
  }
} finally {
  await browser.close()
}
