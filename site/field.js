import { clamp, connection } from './world.js'

export const palettes = [
  ['#52baff', '#ff845c'],
  ['#36e8cd', '#ad80ff'],
  ['#ffce57', '#ff598e']
]

const tau = Math.PI * 2
const { sin, cos } = Math
function randomStream(seed) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 4294967296
  }
}

const random = randomStream(72)
const scatter = () => random() + random() + random() - 1.5
const dust = Array.from({ length: 8500 }, () => ({
  u: random(), off: scatter(), tilt: scatter(), lane: random(), haze: random() < .26, k: random() ** 3
}))

function halo(ctx, x, y, radius, color, alpha) {
  if (radius < 1) return
  const g = ctx.createRadialGradient(x, y, 0, x, y, radius)
  for (const [stop, opacity] of [[0,'ff'], [.15,'99'], [.42,'34'], [1,'00']]) g.addColorStop(stop, color + opacity)
  ctx.globalAlpha = alpha
  ctx.fillStyle = g
  ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2)
}

// A repeatable sky stays fixed to the desktop while the viewport moves.
function sky(ctx, view) {
  const tile = 360
  ctx.fillStyle = '#c9d6ff'
  for (let x = Math.floor(view.x / tile); x * tile < view.x + view.w; x++) {
    for (let y = Math.floor(view.y / tile); y * tile < view.y + view.h; y++) {
      const rand = randomStream(x * 7457 + y * 223 + 855)
      for (let n = 0; n < 182; n++) {
        const px = (x + rand()) * tile, py = (y + rand()) * tile
        const s = .48 + rand() ** 4 * 1.3
        ctx.globalAlpha = .1 + rand() ** 2 * .52
        ctx.fillRect(px, py, s, s)
        if (!n) {
          ctx.fillRect(px - 3, py, 7, .65)
          ctx.fillRect(px, py - 3, .65, 7)
        }
      }
    }
  }
}

function speck(ctx, x, y, s, alpha, waves) {
  for (const wave of waves) {
    const dx = x - wave.x, dy = y - wave.y
    const radius = Math.sqrt(dx * dx + dy * dy) || 1
    const delta = (radius - wave.radius) / 42
    if (Math.abs(delta) < 3) {
      const force = Math.exp(-delta * delta) * wave.gain
      x += force * 34 * dx / radius
      y += force * 34 * dy / radius
      alpha += force * .5
      s *= 1 + force
    }
  }
  ctx.globalAlpha = Math.min(1, alpha)
  ctx.fillRect(x - s / 2, y - s / 2, s, s)
}

// A small set of traveling sparks gives each stream a direction. The tail
// follows the curve's local tangent, so it stays sharp even on a paused frame.
function spark(ctx, x, y, dx, dy, power, color) {
  const size = 1.4 * power
  halo(ctx, x, y, 11 * power, color, .45)
  ctx.strokeStyle = ctx.fillStyle = '#fffaff'
  ctx.lineWidth = size * .72
  ctx.globalAlpha = .67
  ctx.beginPath()
  ctx.moveTo(x, y)
  ctx.lineTo(x - dx * power, y - dy * power)
  ctx.stroke()
  ctx.beginPath()
  ctx.arc(x, y, size, 0, tau)
  ctx.fill()
}

function light(ctx, x, y, scale, color) {
  halo(ctx, x, y, 137 * scale, color, .46)
  halo(ctx, x, y, 53 * scale, color, .82)
  halo(ctx, x, y, 24 * scale, '#ffffff', .74)
  ctx.save()
  ctx.translate(x, y)
  ctx.scale(scale, scale)
  ctx.rotate(-.16)
  for (const [width, height] of [[85, 1.5], [1.4, 33], [42, 4]]) {
    ctx.scale(width, height)
    halo(ctx, 0, 0, 1, '#fffaff', .8)
    ctx.scale(1 / width, 1 / height)
  }
  ctx.globalAlpha = 1
  ctx.fillStyle = '#fffaff'
  ctx.beginPath()
  ctx.arc(0, 0, 5.2, 0, tau)
  ctx.fill()
  ctx.restore()
}

// The same family of curves carries both fine filaments and loose grains.
function vortex(ctx, core, angle, t, mode, color, strength, waves) {
  const { x, y } = core
  const r = Math.max(1, core.size * (1 + strength * .14))
  const speed = t * .21
  const rotation = angle + speed + .38
  const scale = clamp(r / 175, .68, 1.35)
  halo(ctx, x, y, r * 2.45, color, .135)
  halo(ctx, x, y, r * 1.1, color, .18)
  const arms = mode === 2 ? 7 : mode === 1 ? 2 : 3
  function strand(u, lane, spread, drift, size, alpha, shine) {
    const arm = Math.floor(lane * arms)
    const f = lane * arms - arm - .5
    const a = u * 5.7 + arm * tau / arms + f * .77 + drift + rotation
    const ripple = sin(3 * a - speed * 2 + f) * .09
    let d = .055 + u * (.95 + f * .26 + ripple)
    if (mode === 2) d *= .74 + .34 * cos(7 * (a - rotation) + u * 3)
    if (mode === 1) d *= .8 + .29 * cos(2 * (a - angle) - u * 5)
    d = (d + spread) * r
    const px = x + d * cos(a), py = y + d * sin(a)
    if (shine) spark(ctx, px, py, -sin(a) * 9, cos(a) * 9, shine, color)
    else if (size) speck(ctx, px, py, size, alpha, waves)
    else ctx.lineTo(px, py)
  }
  // Fade each arm toward its outer edge. Unequal lengths keep the tips soft.
  const veil = ctx.createRadialGradient(x, y, 0, x, y, r * 1.22)
  veil.addColorStop(0, color + '88')
  veil.addColorStop(.58, color)
  veil.addColorStop(.83, color + '66')
  veil.addColorStop(1, color + '00')
  ctx.strokeStyle = veil
  ctx.fillStyle = color
  for (let j = 0; j < 90; j++) {
    const lane = j / 90
    const thread = j % 6 === 0
    ctx.beginPath()
    for (let k = 0; k <= 95; k++) {
      const u = .09 + k * (.0085 + dust[j].u * .0028)
      const curl = .20 * sin(speed + u * 5 + lane * tau * 3) + .09 * cos(j * 3.2 + u * 4)
      strand(u, lane, .032 * sin(u * 8 + j * 2), curl)
    }
    ctx.lineWidth = (thread ? 1 : .55) * scale
    ctx.globalAlpha = thread ? .29 : .115
    ctx.stroke()
    if (thread) {
      ctx.lineWidth = 6 * scale
      ctx.globalAlpha = .032
      ctx.stroke()
      ctx.lineWidth = 22 * scale
      ctx.globalAlpha = .009
      ctx.stroke()
    }
  }
  for (const { u, lane, tilt, off, k, haze } of dust) {
    const radius = u ** .78
    const spread = off * (haze ? .7 : .104) * (.2 + radius)
    const drift = tilt * (haze ? 3 : .21) + .24 * sin(speed + u * 5)
    strand(radius, lane, spread, drift, (.54 + k * 1.27) * scale, (.3 + k * .66) * (haze ? .65 : 1))
  }
  for (let i = 0; i < 38; i++) {
    const { u, lane, tilt, k } = dust[i]
    const p = (u + t * (.026 + k * .04)) % 1
    const power = (.65 + k) * scale * sin(p * Math.PI)
    if (power > .3) strand(p, lane, tilt * .06, .16 * sin(speed + p * 5), 0, 0, power)
  }
  light(ctx, x, y, scale, color)
}

// The two cores share an accretion ring as they approach one another.
function ring(ctx, a, b, t, scale, proximity, colors) {
  const x = (a.x + b.x) / 2, y = (a.y + b.y) / 2
  const angle = Math.atan2(b.y - a.y, b.x - a.x)
  const radius = scale * (.85 + .18 * proximity)
  ctx.save()
  ctx.translate(x, y)
  ctx.rotate(angle)
  ctx.scale(1, .32 + .22 * proximity)
  const rim = ctx.createLinearGradient(-radius, 0, radius, 0)
  rim.addColorStop(0, colors[a.color])
  rim.addColorStop(.5, '#d6dbff')
  rim.addColorStop(1, colors[b.color])
  ctx.strokeStyle = ctx.fillStyle = rim
  for (let j = 0; j < 19; j++) {
    ctx.beginPath()
    const off = dust[j].off
    const start = dust[j].lane * tau + t * (.38 + off * .15)
    ctx.arc(0, 0, radius * (1 + off * .12), start, start + 4)
    ctx.globalAlpha = proximity * .24
    ctx.lineWidth = .85
    ctx.stroke()
    ctx.globalAlpha = proximity * .047
    ctx.lineWidth = 9
    ctx.stroke()
  }
  for (let j = 0; j < 1300; j++) {
    const { u, off, k } = dust[j]
    const theta = tau * u + t * (.5 + k * .24)
    const r = radius * (1 + off * .24)
    ctx.globalAlpha = proximity * (.28 + k * .6)
    ctx.fillRect(r * cos(theta), r * sin(theta), k + .8, k + 1.6)
  }
  ctx.restore()
}

function current(ctx, a, b, t, mode, colors, waves) {
  const { distance, strength, scale } = connection(a, b)
  const proximity = clamp(1.6 - distance / scale, 0, 1)
  if (proximity) ring(ctx, a, b, t, scale, proximity, colors)
  if (distance < 1) return
  const dx = b.x - a.x, dy = b.y - a.y
  const width = Math.min(scale, distance * .36)
  const nx = -dy / distance * width, ny = dx / distance * width
  const gradient = ctx.createLinearGradient(a.x, a.y, b.x, b.y)
  const blend = .16 + .22 * strength
  gradient.addColorStop(.5 - blend, colors[a.color])
  gradient.addColorStop(.5, '#b8a1fa')
  gradient.addColorStop(.5 + blend, colors[b.color])
  ctx.strokeStyle = ctx.fillStyle = gradient
  function point(u, lane, noise, s, alpha, capture) {
    const v = tau * u
    const env = sin(v / 2)
    const twist = .38 * sin(v + t * .38) + .24 * sin(v * 2 - t * .3)
    let offset = -.36 * sin(v) + lane * twist
    if (mode === 1) {
      const side = lane < 0 ? -1 : 1
      offset = side * .47 * sin(v * 1.6 + lane * .36 + t * .6)
    }
    if (mode === 2) offset = .68 * lane * sin(v * 1.5 + t * .4)
    offset = offset * env + noise * (.3 + env)
    const x = a.x + dx * u + nx * offset, y = a.y + dy * u + ny * offset
    if (capture) return { x, y }
    if (s) speck(ctx, x, y, s, alpha, waves)
    else ctx.lineTo(x, y)
  }
  ctx.lineWidth = .65
  for (let j = 0; j < 52; j++) {
    ctx.beginPath()
    for (let k = 0; k <= 100; k++) point(k / 100, j / 26 - 1, .034 * sin(j + k * .08))
    ctx.globalAlpha = (.046 + strength * .084) * (1 + (j % 7 === 0))
    ctx.stroke()
    if (j % 4 === 0) {
      ctx.lineWidth = 8
      ctx.globalAlpha = .028 * strength
      ctx.stroke()
      ctx.lineWidth = .65
    }
  }
  for (let i = 0; i < 5100; i++) {
    const { u, lane, off, tilt, k } = dust[i]
    const p = (u + t * (.065 + k * .036)) % 1
    point(i % 2 ? p : 1 - p, lane * 2 - 1, off * (.065 + .32 * tilt ** 2),
      .48 + k * 1.25, (.24 + k * .65) * (.38 + .62 * strength))
  }
  for (let i = 0; i < 24; i++) {
    const { u, lane, k } = dust[i]
    const p = (u + t * (.075 + k * .045)) % 1
    const power = (.55 + k) * sin(p * Math.PI)
    if (power < .25) continue
    const head = i % 2 ? p : 1 - p
    const tail = head + (i % 2 ? -1 : 1) * Math.min(.03, 12 / distance)
    const at = v => point(v, lane * 2 - 1, 0, 0, 0, true)
    const h = at(head), l = at(tail)
    spark(ctx, h.x, h.y, h.x - l.x, h.y - l.y, power, colors[i % 2 ? a.color : b.color])
  }
}

export function paint(ctx, view, cores, t, state, pulses) {
  const colors = palettes[state.palette]
  ctx.globalCompositeOperation = 'source-over'
  ctx.globalAlpha = 1
  ctx.fillStyle = '#060710'
  ctx.fillRect(0, 0, view.w, view.h)
  ctx.save()
  ctx.translate(-view.x, -view.y)
  ctx.globalCompositeOperation = 'lighter'
  sky(ctx, view)
  const waves = pulses.map(p => ({ ...p, radius: (t - p.start) * 410, gain: clamp(1 - (t - p.start) / 3, 0, 1) }))
  for (const w of waves) {
    ctx.globalAlpha = w.gain * .38
    ctx.strokeStyle = '#c3d6ff'
    ctx.lineWidth = 1.2
    ctx.beginPath()
    ctx.arc(w.x, w.y, Math.max(0, w.radius), 0, tau)
    ctx.stroke()
  }
  for (let i = 1; i < cores.length; i++) current(ctx, cores[i - 1], cores[i], t, state.mode, colors, waves)
  cores.forEach((core, i) => {
    const next = cores[i + 1] ?? cores[i - 1]
    const angle = Math.atan2(next.y - core.y, next.x - core.x)
    vortex(ctx, core, angle, t, state.mode, colors[core.color], connection(core, next).strength, waves)
  })
  ctx.restore()
}
