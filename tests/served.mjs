import { scratch } from './scratch.mjs'
// Rehearse the exact site build on loopback under a non-root path.
// Only files already inside dist/ are eligible to be served.
import { createServer } from 'node:http'
import { once } from 'node:events'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { extname, join, sep } from 'node:path'
import assert from 'node:assert/strict'
const prefix = '/preview/wait-for-it/'
const types = {
  '.css': 'text/css',
  '.js': 'text/javascript',
  '.html': 'text/html',
  '.svg': 'image/svg+xml',
  '.mp4': 'video/mp4',
  '.srt': 'application/x-subrip',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain',
  '.png': 'image/png',
}
const files = new Map()
for (const f of readdirSync('dist', { recursive: true })) {
  const path = join('dist', f)
  if (statSync(path).isFile()) files.set(prefix + f.split(sep).join('/'), path)
}
const seen = new Set()
const server = createServer((req, res) => {
  const key = req.url === prefix ? prefix + 'index.html' : req.url
  const file = files.get(key)
  if (!file || req.method !== 'GET') {
    res.writeHead(404).end()
    return
  }
  seen.add(key.slice(prefix.length))
  res.writeHead(200, {
    'Content-Type': types[extname(file)] || 'application/octet-stream',
    'Cache-Control': 'no-store',
    'Content-Security-Policy':
      "default-src 'self'; script-src 'self'; connect-src 'self'; media-src 'self' blob:; font-src 'self' data:; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; object-src 'none'",
    'X-Content-Type-Options': 'nosniff',
  })
  res.end(readFileSync(file))
})
try {
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  process.env.TEST_URL = 'http://127.0.0.1:' + server.address().port + prefix
  process.env.QA_DIR = scratch()
  await import('./browser.mjs')
  for (const expected of ['index.html', 'samples/Race.mp4', 'samples/Race.srt'])
    assert.ok(seen.has(expected), expected)
  assert.ok(!seen.has('samples/Mars.mp4'), 'Only load the sample in use')
  console.log('Hosted assets under nested path', Array.from(seen))
} finally {
  server.close()
}
