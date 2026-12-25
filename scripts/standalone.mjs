// Compile the same app for double-click use, without a server or remote assets.
import { readFileSync, writeFileSync, mkdirSync, readdirSync, existsSync } from 'node:fs'
import { resolve } from 'node:path'

const read = (file) => readFileSync(resolve('dist', file), 'utf8')
const samples = Object.fromEntries(
  readdirSync('dist/samples')
    .filter((f) => /^(Race|Mars)\.(mp4|srt)$/.test(f))
    .map((f) => [f, readFileSync('dist/samples/' + f, 'base64')]),
)
if (Object.keys(samples).length !== 4) throw new Error('Missing sample media.')
const lock = JSON.parse(readFileSync('package-lock.json', 'utf8'))
const header =
  'Wait for It. — third-party notices\n\nInSight footage and audio courtesy NASA/JPL-Caltech. Shortened, reframed from 360 degrees. Early caption recreated for this exercise. No endorsement implied.\nhttps://science.nasa.gov/resource/nasa-insight-mission-control-mars-landing-celebration-360-video/\n\nThe sources below are the unmodified package archives for the versions used by this build. Mediabunny is available in source form at the URL in its entry under MPL 2.0.\n\n'
const licenses =
  header +
  [
    '@fontsource-variable/inter',
    '@fontsource-variable/newsreader',
    'react',
    'react-dom',
    'scheduler',
    'mediabunny',
    '@types/dom-webcodecs',
    '@types/dom-mediacapture-transform',
  ]
    .flatMap((name) => {
      const file = ['LICENSE', 'LICENSE.txt', 'LICENSE.md', 'LICENSE-MIT']
        .map((f) => 'node_modules/' + name + '/' + f)
        .find((f) => existsSync(f))
      if (!file) throw new Error('Missing third-party license for ' + name)
      const item = lock.packages['node_modules/' + name]
      return [
        name +
          ' ' +
          item.version +
          ' · ' +
          item.license +
          '\n' +
          item.resolved +
          '\n\n' +
          readFileSync(file, 'utf8'),
      ]
    })
    .join('\n\n')
writeFileSync('dist/THIRD_PARTY.txt', licenses)
const page = read('index.html')
  .replace(
    /<script type="module" crossorigin src="([^"]+)"><\/script>/,
    (_, p) =>
      '<script>window.embeddedSamples=' +
      JSON.stringify(samples) +
      '</script>\n<script type="module">' +
      read(p).replace(/<\/script/gi, '<\\/script') +
      '</script>',
  )
  .replace(/<link rel="stylesheet" crossorigin href="([^"]+)">/, (_, p) => '<style>' + read(p) + '</style>')
  .replace(
    '</body>',
    () =>
      '<template id="third-party">' +
      licenses.replaceAll('&', '&amp;').replaceAll('<', '&lt;') +
      '</template></body>',
  )
if (page.includes('src="./assets/') || page.includes('href="./assets/'))
  throw new Error('Standalone file would depend on external assets.')
mkdirSync('portable', { recursive: true })
writeFileSync('portable/Wait for It.html', page)
console.log('Standalone editor ready in portable/Wait for It.html')
