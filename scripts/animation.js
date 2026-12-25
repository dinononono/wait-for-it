// Original artwork for the Race sample. Units are pixels on a 1920 × 1080 canvas.
// All time arguments are in media seconds. The first frame at the line is #80.
const canvas = document.querySelector('canvas')
const ctx = canvas.getContext('2d', { alpha: false })
const W = 1920,
  H = 1080
const paper = '#faf8f3',
  ink = '#161616'
const clamp = (n) => Math.min(1, Math.max(0, n))
const smooth = (t) => clamp(t) ** 2 * (3 - 2 * clamp(t))
const mix = (a, b, t) => a + (b - a) * t
function rect(x, y, w, h, color, r = 0) {
  ctx.beginPath()
  ctx.roundRect(x, y, w, h, r)
  ctx.fillStyle = color
  ctx.fill()
}
function circle(x, y, r, color) {
  ctx.beginPath()
  ctx.arc(x, y, r, 0, Math.PI * 2)
  ctx.fillStyle = color
  ctx.fill()
}
function shape(points, color, width = 0) {
  ctx.beginPath()
  points.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)))
  if (width) {
    ctx.strokeStyle = color
    ctx.lineWidth = width
    ctx.stroke()
  } else {
    ctx.closePath()
    ctx.fillStyle = color
    ctx.fill()
  }
}
function type(
  text,
  x,
  y,
  size,
  weight = 500,
  color = ink,
  align = 'left',
  face = 'Inter',
  spacing = -0.035,
) {
  ctx.font =
    (face === 'Italic' ? 'italic ' : '') + weight + ' ' + size + 'px ' + (face === 'Italic' ? 'News' : face)
  ctx.letterSpacing = spacing * size + 'px'
  ctx.textAlign = align
  ctx.fillStyle = color
  ctx.fillText(text, x, y)
}
function gradient(x1, y1, x2, y2, stops) {
  const g = ctx.createLinearGradient(x1, y1, x2, y2)
  for (const [f, c] of stops) g.addColorStop(f, c)
  return g
}

// Hermite interpolation keeps velocity continuous through each lead change.
function position(keys, t) {
  const k = keys.findIndex(([s]) => s >= t)
  if (k === 0) return keys[0][1]
  if (k < 0) return keys.at(-1)[1]
  const [s0, a, v0] = keys[k - 1],
    [s1, b, v1] = keys[k]
  const d = s1 - s0,
    u = (t - s0) / d
  return mix(a, b, smooth(u)) + d * u * (1 - u) * ((1 - u) * v0 - u * v1)
}
const redKeys = [
  [0, 352, 420],
  [0.72, 665, 390],
  [1.24, 833, 310],
  [2, 1158, 412],
  [2.72, 1436, 340],
  [3.2, 1546, 200],
  [3.68, 1635, 143],
  [5, 1784, 100],
]
const blueKeys = [
  [0, 298, 365],
  [0.72, 596, 472],
  [1.24, 853, 420],
  [2, 1150, 385],
  [2.72, 1403, 318],
  [3.2, 1598, 470],
  [3.68, 1747, 164],
  [5, 1886, 60],
]
const finishX = 1590
const tails = new Map()
function trail(isBlue) {
  if (tails.has(isBlue)) return tails.get(isBlue)
  const tail = document.createElement('canvas')
  tail.width = 1340
  tail.height = 400
  const c = tail.getContext('2d')
  const data = c.createImageData(tail.width, tail.height)
  const p = data.data
  const tone = isBlue ? [7, 74, 255] : [255, 44, 29]
  for (let j = 0; j < tail.height; j++) {
    for (let i = 0; i < tail.width; i++) {
      const dx = 1 - i / tail.width,
        dy = (j - 200) / 100
      const v = Math.pow(1 - dx, 1.3)
      const line = Math.exp(-Math.pow(Math.abs(dy) / (0.84 + dx * 0.54), 2.55))
      const inside = Math.exp(-Math.pow(dy, 2) * 8.5)
      const glow = 0.12 * Math.exp(-dy * dy * 0.51)
      const a =
        (line * 0.74 + inside * 0.14 + glow) *
        v *
        (1 - (1 - smooth(dx / 0.055)) * smooth((Math.abs(dy) - 0.58) / 0.5))
      const idx = (j * tail.width + i) * 4
      p[idx] = tone[0]
      p[idx + 1] = tone[1]
      p[idx + 2] = tone[2]
      p[idx + 3] = Math.round(245 * a)
    }
  }
  c.putImageData(data, 0, 0)
  tails.set(isBlue, tail)
  return tail
}

function racer(x, y, isBlue, t) {
  const speed =
    (position(isBlue ? blueKeys : redKeys, t + 0.01) - position(isBlue ? blueKeys : redKeys, t - 0.01)) /
    0.02
  const length = Math.min(1320, 570 + 1.75 * speed)
  const rear = x - (isBlue ? 180 : 95)
  ctx.save()
  ctx.globalAlpha = 0.82 + 0.1 * clamp(speed / 380)
  ctx.drawImage(trail(isBlue), rear - length + 4, y - 200, length, 400)
  ctx.restore()
  if (isBlue) {
    shape(
      [
        [x - 181, y - 106],
        [x + 1, y],
        [x - 181, y + 106],
      ],
      gradient(x - 130, y - 105, x - 50, y + 105, [
        [0, '#396aff'],
        [0.51, '#1161ff'],
        [1, '#0451ff'],
      ]),
    )
  } else {
    circle(
      x - 101,
      y,
      101,
      gradient(x - 105, y - 105, x - 40, y + 92, [
        [0, '#ff5637'],
        [0.55, '#ff4128'],
        [1, '#fa2c22'],
      ]),
    )
  }
}
function race(t) {
  rect(
    0,
    0,
    W,
    H,
    gradient(0, 0, W, H, [
      [0, '#050e2a'],
      [0.55, '#040b25'],
      [1, '#030a1f'],
    ]),
  )
  const r = position(redKeys, t),
    b = position(blueKeys, t)
  // A small set of track ticks defines motion without adding any text.
  for (let i = 0; i < 22; i++) {
    const x = finishX - i * 97.5
    if (x < 0) break
    const h = i % 4 === 0 ? 20 : 10
    rect(x, 0, 2, h, 'rgba(192,206,255,0.27)')
    rect(x, H - h, 2, h, 'rgba(192,206,255,0.27)')
  }
  rect(finishX, 0, 72, H, '#050506')
  for (let j = 0; j < 30; j++) rect(finishX + (j % 2) * 36, 36 * j, 36, 36, '#fffaf1')
  racer(r, 352, false, t)
  racer(b, 600, true, t)
}

window.drawFrame = (name, n) => {
  ctx.setTransform(canvas.width / W, 0, 0, canvas.height / H, 0, 0)
  if (name !== 'Race') throw new Error('Only Race is animated.')
  race(n / 25)
  return canvas.toDataURL('image/png').split(',')[1]
}
