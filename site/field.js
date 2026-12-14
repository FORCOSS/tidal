import { clamp, connection } from './world.js'

export const palettes = [
  ['#68caff', '#ff936c'],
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

// The same family of curves carries both fine filaments and loose grains.
function vortex(ctx, core, angle, t, mode, color, strength, waves) {
  const { x, y } = core
  const r = core.size * (1 + strength * .14)
  const speed = t * .21
  const rotation = angle + speed
  const scale = clamp(r / 175, .68, 1.35)
  halo(ctx, x, y, r * 2.45, color, .125)
  halo(ctx, x, y, r * 1.1, color, .18)
  const arms = mode === 2 ? 7 : mode === 1 ? 2 : 3
  function strand(u, lane, spread, drift, size, alpha) {
    const arm = Math.floor(lane * arms)
    const f = lane * arms - arm - .5
    const a = u * 5.7 + arm * tau / arms + f * .77 + drift + rotation
    const ripple = sin(3 * a - speed * 2 + f) * .09
    let d = .055 + u * (.95 + f * .26 + ripple)
    if (mode === 2) d *= .74 + .34 * cos(7 * (a - rotation) + u * 3)
    if (mode === 1) d *= .8 + .29 * cos(2 * (a - angle) - u * 5)
    d = (d + spread) * r
    const px = x + d * cos(a), py = y + d * sin(a)
    if (size) speck(ctx, px, py, size, alpha, waves)
    else ctx.lineTo(px, py)
  }
  ctx.strokeStyle = ctx.fillStyle = color
  ctx.lineWidth = .63 * scale
  for (let j = 0; j < 66; j++) {
    ctx.beginPath()
    for (let k = 0; k <= 95; k++) {
      const u = .07 + k * .0096
      strand(u, j / 66, .026 * sin(u * 8 + j * 2), 0)
    }
    ctx.globalAlpha = .065 + .07 * (j % 4 === 0)
    ctx.stroke()
  }
  for (const { u, lane, tilt, off, k, haze } of dust) {
    const radius = u ** .78
    const spread = off * (haze ? .7 : .104) * (.2 + radius)
    const drift = tilt * (haze ? 3 : .21) + .24 * sin(speed + u * 5)
    strand(radius, lane, spread, drift, (.55 + k * 1.38) * scale, (.28 + k * .62) * (haze ? .65 : 1))
  }
  halo(ctx, x, y, r * .53, color, .48)
  halo(ctx, x, y, r * .21, color, .87)
  halo(ctx, x, y, r * .12, '#ffffff', .66)
  ctx.globalAlpha = 1
  ctx.fillStyle = '#ffffff'
  ctx.beginPath()
  ctx.arc(x, y, 6 * scale, 0, tau)
  ctx.fill()
}

function current(ctx, a, b, t, mode, colors, waves) {
  const { distance, strength, scale } = connection(a, b)
  if (distance < 1) return
  const dx = b.x - a.x, dy = b.y - a.y
  const width = Math.min(scale, distance * .36)
  const nx = -dy / distance * width, ny = dx / distance * width
  const gradient = ctx.createLinearGradient(a.x, a.y, b.x, b.y)
  gradient.addColorStop(.24, colors[a.color])
  gradient.addColorStop(.5, '#d6c6ff')
  gradient.addColorStop(.76, colors[b.color])
  ctx.strokeStyle = ctx.fillStyle = gradient
  function point(u, lane, noise, s, alpha) {
    const v = tau * u
    const env = sin(v / 2)
    const twist = .38 * sin(v + t * .38) + .24 * sin(v * 2 - t * .3)
    let offset = -.36 * sin(v) + lane * twist
    if (mode === 1) offset = .54 * cos(v * 2 + lane * .95 + t * .65)
    if (mode === 2) offset = .68 * lane * sin(v * 1.5 + t * .4)
    offset = offset * env + noise * (.3 + env)
    const x = a.x + dx * u + nx * offset, y = a.y + dy * u + ny * offset
    if (s) speck(ctx, x, y, s, alpha, waves)
    else ctx.lineTo(x, y)
  }
  ctx.lineWidth = .65
  for (let j = 0; j < 52; j++) {
    ctx.beginPath()
    for (let k = 0; k <= 100; k++) point(k / 100, j / 26 - 1, .034 * sin(j + k * .08))
    ctx.globalAlpha = (.035 + strength * .075) * (1 + (j % 7 === 0))
    ctx.stroke()
  }
  for (let i = 0; i < 5100; i++) {
    const { u, lane, off, tilt, k } = dust[i]
    const p = (u + t * (.065 + k * .036)) % 1
    point(i % 2 ? p : 1 - p, lane * 2 - 1, off * (.065 + .32 * tilt ** 2),
      .48 + k * 1.25, (.24 + k * .65) * (.38 + .62 * strength))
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
