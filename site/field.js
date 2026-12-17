import { clamp, connection, links } from './world.js'

export const palettes = [
  ['#52baff', '#ff845c', '#a985ff', '#57e3c6'],
  ['#36e8cd', '#ad80ff', '#52baff', '#ff7fb6'],
  ['#ffce57', '#ff598e', '#ff845c', '#7ee6ff']
]

const tau = Math.PI * 2
const { sin, cos } = Math
const scratch = [0, 0]
const tailScratch = [0, 0]

function randomStream(seed) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 4294967296
  }
}

const random = randomStream(72)
const scatter = () => random() + random() + random() - 1.5
const dust = Array.from({ length: 8500 }, (_, i) => {
  const u = random(), off = scatter(), tilt = scatter(), lane = random(), haze = random() < .26, k = random() ** 3
  const r = u ** .78
  return {
    u, off, tilt, lane, haze, k,
    dir: i & 1,
    r,
    vSpread: off * (haze ? .7 : .104) * (.2 + r),
    vDrift: tilt * (haze ? 3 : .21),
    vSpeed: u * 5,
    vSize: .54 + k * 1.27,
    vAlpha: (.3 + k * .66) * (haze ? .65 : 1),
    cLane: lane * 2 - 1,
    cNoise: off * (.065 + .32 * tilt ** 2),
    cSpeed: .065 + k * .036,
    cSize: .48 + k * 1.25,
    cAlpha: .24 + k * .65,
    rFactor: 1 + off * .24,
    rSpeed: .5 + k * .24,
    rAlpha: .28 + k * .6,
    rw: k + .8,
    rh: k + 1.6
  }
})

function bucketBy(items, count, getAlpha) {
  const groups = Array.from({ length: count }, () => [])
  for (const item of items) {
    const a = getAlpha(item)
    const idx = Math.min(count - 1, Math.max(0, Math.floor(a * count)))
    groups[idx].push(item)
  }
  return groups.filter(g => g.length).map(group => ({
    alpha: group.reduce((sum, item) => sum + getAlpha(item), 0) / group.length,
    items: group
  }))
}

const vortexBuckets = bucketBy(dust, 32, d => d.vAlpha)
const currentBuckets = bucketBy(dust.slice(0, 5100), 32, d => d.cAlpha)
const ringBuckets = bucketBy(dust.slice(0, 1300), 24, d => d.rAlpha)

function makeCanvas(w, h) {
  if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(w, h)
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  return canvas
}

const glows = new Map()
function glowSprite(color) {
  let sprite = glows.get(color)
  if (sprite) return sprite
  const size = 128, half = size / 2
  sprite = makeCanvas(size, size)
  const gctx = sprite.getContext('2d')
  const g = gctx.createRadialGradient(half, half, 0, half, half, half)
  for (const [stop, opacity] of [[0, 'ff'], [.15, '99'], [.42, '34'], [1, '00']]) g.addColorStop(stop, color + opacity)
  gctx.fillStyle = g
  gctx.fillRect(0, 0, size, size)
  glows.set(color, sprite)
  return sprite
}

function halo(ctx, x, y, radius, color, alpha) {
  if (radius < 1) return
  ctx.globalAlpha = alpha
  ctx.drawImage(glowSprite(color), x - radius, y - radius, radius * 2, radius * 2)
}

const tileSize = 360
const tilePad = 4
const skyTileCap = 64
const skyTiles = new Map()

function getSkyTile(tx, ty, scale) {
  const key = `${tx},${ty},${scale}`
  let tile = skyTiles.get(key)
  if (tile) {
    skyTiles.delete(key)
    skyTiles.set(key, tile)
    return tile
  }
  const span = tileSize + tilePad * 2
  const dim = Math.round(span * scale)
  tile = makeCanvas(dim, dim)
  const tctx = tile.getContext('2d')
  tctx.setTransform(dim / span, 0, 0, dim / span, 0, 0)
  tctx.globalCompositeOperation = 'lighter'
  tctx.fillStyle = '#c9d6ff'
  const rand = randomStream(tx * 7457 + ty * 223 + 855)
  for (let n = 0; n < 182; n++) {
    const px = tilePad + rand() * tileSize, py = tilePad + rand() * tileSize
    const s = .48 + rand() ** 4 * 1.3
    tctx.globalAlpha = .1 + rand() ** 2 * .52
    tctx.fillRect(px, py, s, s)
    if (!n) {
      tctx.fillRect(px - 3, py, 7, .65)
      tctx.fillRect(px, py - 3, .65, 7)
    }
  }
  if (skyTiles.size >= skyTileCap) skyTiles.delete(skyTiles.keys().next().value)
  skyTiles.set(key, tile)
  return tile
}

// A repeatable sky stays fixed to the desktop while the viewport moves.
function sky(ctx, view) {
  const scale = ctx.getTransform?.().a || 1
  const span = tileSize + tilePad * 2
  ctx.globalAlpha = 1
  for (let x = Math.floor(view.x / tileSize); x * tileSize < view.x + view.w; x++) {
    for (let y = Math.floor(view.y / tileSize); y * tileSize < view.y + view.h; y++) {
      const tile = getSkyTile(x, y, scale)
      ctx.drawImage(tile, x * tileSize - tilePad, y * tileSize - tilePad, span, span)
    }
  }
}

function drawDisturbed(ctx, x, y, s, baseAlpha, waves, wake, dirtyAlpha) {
  let touched = false, alpha = baseAlpha
  if (wake) {
    const dx = x - wake.x, dy = y - wake.y, d2 = dx * dx + dy * dy
    if (d2 < 12100) {
      const dist = Math.sqrt(d2) || 1
      const f = 1 - dist / 110
      const w = f * f * .55
      const inv = 1 / dist
      x += (dx * inv * 16 - dy * inv * 7) * w
      y += (dy * inv * 16 + dx * inv * 7) * w
      alpha += w * .45
      s *= 1 + w * .45
      touched = true
    }
  }
  for (let i = 0; i < waves.length; i++) {
    const wave = waves[i]
    const dx = x - wave.x, dy = y - wave.y
    const radius = Math.sqrt(dx * dx + dy * dy) || 1
    const delta = (radius - wave.radius) / 42
    if (Math.abs(delta) < 3) {
      const force = Math.exp(-delta * delta) * wave.gain
      x += force * 34 * dx / radius
      y += force * 34 * dy / radius
      alpha += force * .5
      s *= 1 + force
      touched = true
    }
  }
  if (touched) {
    ctx.globalAlpha = Math.min(1, alpha)
    dirtyAlpha = true
  } else if (dirtyAlpha) {
    ctx.globalAlpha = baseAlpha
    dirtyAlpha = false
  }
  const hs = s * .5
  ctx.fillRect(x - hs, y - hs, s, s)
  return dirtyAlpha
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

function vortexAngle(u, lane, drift, arms, rotation) {
  const arm = Math.floor(lane * arms)
  const f = lane * arms - arm - .5
  return { a: u * 5.7 + arm * tau / arms + f * .77 + drift + rotation, f }
}

// The same family of curves carries both fine filaments and loose grains.
function vortex(ctx, core, angle, t, mode, color, strength, waves, wake) {
  const { x, y } = core
  const r = Math.max(1, core.size * (1 + strength * .14))
  const speed = t * .21
  const rotation = angle + speed + .38
  const scale = clamp(r / 175, .68, 1.35)
  halo(ctx, x, y, r * 2.45, color, .135)
  halo(ctx, x, y, r * 1.1, color, .18)
  const arms = mode === 2 ? 7 : mode === 1 ? 2 : 3
  const armStep = tau / arms
  const twoSpeed = speed * 2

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
    const arm = Math.floor(lane * arms)
    const f = lane * arms - arm - .5
    const baseAngle = arm * armStep + f * .77 + rotation
    const lanePhase = lane * tau * 3 + speed
    const uStep = .0085 + dust[j].u * .0028
    const thread = j % 6 === 0
    ctx.beginPath()
    for (let k = 0; k <= 95; k++) {
      const u = .09 + k * uStep
      const curl = .20 * sin(lanePhase + u * 5) + .09 * cos(j * 3.2 + u * 4)
      const a = u * 5.7 + baseAngle + curl
      const ripple = sin(3 * a - twoSpeed + f) * .09
      let d = .055 + u * (.95 + f * .26 + ripple)
      if (mode === 2) d *= .74 + .34 * cos(7 * (a - rotation) + u * 3)
      else if (mode === 1) d *= .8 + .29 * cos(2 * (a - angle) - u * 5)
      d = (d + .032 * sin(u * 8 + j * 2)) * r
      const px = x + d * cos(a), py = y + d * sin(a)
      if (k) ctx.lineTo(px, py)
      else ctx.moveTo(px, py)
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

  const disturbed = waves.length > 0 || wake !== null
  for (let b = 0; b < vortexBuckets.length; b++) {
    const bucket = vortexBuckets[b]
    const baseAlpha = bucket.alpha
    const items = bucket.items
    ctx.globalAlpha = baseAlpha
    let dirtyAlpha = false
    for (let i = 0; i < items.length; i++) {
      const item = items[i]
      const u = item.r
      const arm = Math.floor(item.lane * arms)
      const f = item.lane * arms - arm - .5
      const a = u * 5.7 + arm * armStep + f * .77 + item.vDrift + .24 * sin(speed + item.vSpeed) + rotation
      const ripple = sin(3 * a - twoSpeed + f) * .09
      let d = .055 + u * (.95 + f * .26 + ripple)
      if (mode === 2) d *= .74 + .34 * cos(7 * (a - rotation) + u * 3)
      else if (mode === 1) d *= .8 + .29 * cos(2 * (a - angle) - u * 5)
      d = (d + item.vSpread) * r
      const px = x + d * cos(a), py = y + d * sin(a)
      const size = item.vSize * scale
      if (disturbed) {
        dirtyAlpha = drawDisturbed(ctx, px, py, size, baseAlpha, waves, wake, dirtyAlpha)
      } else {
        const hs = size * .5
        ctx.fillRect(px - hs, py - hs, size, size)
      }
    }
  }

  for (let i = 0; i < 38; i++) {
    const { u, lane, tilt, k } = dust[i]
    const p = (u + t * (.026 + k * .04)) % 1
    const power = (.65 + k) * scale * sin(p * Math.PI)
    if (power > .3) {
      const { a, f } = vortexAngle(p, lane, .16 * sin(speed + p * 5), arms, rotation)
      const ripple = sin(3 * a - twoSpeed + f) * .09
      let d = .055 + p * (.95 + f * .26 + ripple)
      if (mode === 2) d *= .74 + .34 * cos(7 * (a - rotation) + p * 3)
      else if (mode === 1) d *= .8 + .29 * cos(2 * (a - angle) - p * 5)
      d = (d + tilt * .06) * r
      spark(ctx, x + d * cos(a), y + d * sin(a), -sin(a) * 9, cos(a) * 9, power, color)
    }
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
  rim.addColorStop(0, colors[a.color % colors.length])
  rim.addColorStop(.5, '#d6dbff')
  rim.addColorStop(1, colors[b.color % colors.length])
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
  for (let bIdx = 0; bIdx < ringBuckets.length; bIdx++) {
    const bucket = ringBuckets[bIdx]
    const items = bucket.items
    ctx.globalAlpha = proximity * bucket.alpha
    for (let j = 0; j < items.length; j++) {
      const item = items[j]
      const theta = tau * item.u + t * item.rSpeed
      const r = radius * item.rFactor
      ctx.fillRect(r * cos(theta), r * sin(theta), item.rw, item.rh)
    }
  }
  ctx.restore()
}

function currentXY(u, lane, noise, ax, ay, dx, dy, nx, ny, mode, t, out) {
  const v = tau * u
  const env = sin(v / 2)
  let offset
  if (mode === 1) {
    offset = (lane < 0 ? -1 : 1) * .47 * sin(v * 1.6 + lane * .36 + t * .6)
  } else if (mode === 2) {
    offset = .68 * lane * sin(v * 1.5 + t * .4)
  } else {
    offset = -.36 * sin(v) + lane * (.38 * sin(v + t * .38) + .24 * sin(v * 2 - t * .3))
  }
  offset = offset * env + noise * (.3 + env)
  out[0] = ax + dx * u + nx * offset
  out[1] = ay + dy * u + ny * offset
}

function current(ctx, a, b, t, mode, colors, waves, wake) {
  const { distance, strength, scale } = connection(a, b)
  const proximity = clamp(1.6 - distance / scale, 0, 1)
  if (proximity) ring(ctx, a, b, t, scale, proximity, colors)
  if (distance < 1) return
  const dx = b.x - a.x, dy = b.y - a.y
  const width = Math.min(scale, distance * .36)
  const nx = -dy / distance * width, ny = dx / distance * width
  const gradient = ctx.createLinearGradient(a.x, a.y, b.x, b.y)
  const blend = .16 + .22 * strength
  const colorA = colors[a.color % colors.length]
  const colorB = colors[b.color % colors.length]
  gradient.addColorStop(.5 - blend, colorA)
  gradient.addColorStop(.5, '#b8a1fa')
  gradient.addColorStop(.5 + blend, colorB)
  ctx.strokeStyle = ctx.fillStyle = gradient
  ctx.lineWidth = .65

  for (let j = 0; j < 52; j++) {
    const lane = j / 26 - 1
    ctx.beginPath()
    for (let k = 0; k <= 100; k++) {
      currentXY(k / 100, lane, .034 * sin(j + k * .08), a.x, a.y, dx, dy, nx, ny, mode, t, scratch)
      if (k) ctx.lineTo(scratch[0], scratch[1])
      else ctx.moveTo(scratch[0], scratch[1])
    }
    ctx.globalAlpha = (.046 + strength * .084) * (1 + (j % 7 === 0))
    ctx.stroke()
    if (j % 4 === 0) {
      ctx.lineWidth = 8
      ctx.globalAlpha = .028 * strength
      ctx.stroke()
      ctx.lineWidth = .65
    }
  }

  const strengthScale = .38 + .62 * strength
  const disturbed = waves.length > 0 || wake !== null
  for (let bIdx = 0; bIdx < currentBuckets.length; bIdx++) {
    const bucket = currentBuckets[bIdx]
    const baseAlpha = bucket.alpha * strengthScale
    const items = bucket.items
    ctx.globalAlpha = baseAlpha
    let dirtyAlpha = false
    for (let i = 0; i < items.length; i++) {
      const item = items[i]
      const p = (item.u + t * item.cSpeed) % 1
      currentXY(item.dir ? p : 1 - p, item.cLane, item.cNoise, a.x, a.y, dx, dy, nx, ny, mode, t, scratch)
      if (disturbed) {
        dirtyAlpha = drawDisturbed(ctx, scratch[0], scratch[1], item.cSize, baseAlpha, waves, wake, dirtyAlpha)
      } else {
        const hs = item.cSize * .5
        ctx.fillRect(scratch[0] - hs, scratch[1] - hs, item.cSize, item.cSize)
      }
    }
  }

  const tailStep = Math.min(.03, 12 / distance)
  for (let i = 0; i < 24; i++) {
    const { u, cLane, k, dir } = dust[i]
    const p = (u + t * (.075 + k * .045)) % 1
    const power = (.55 + k) * sin(p * Math.PI)
    if (power < .25) continue
    const head = dir ? p : 1 - p
    const tail = head + (dir ? -1 : 1) * tailStep
    currentXY(head, cLane, 0, a.x, a.y, dx, dy, nx, ny, mode, t, scratch)
    currentXY(tail, cLane, 0, a.x, a.y, dx, dy, nx, ny, mode, t, tailScratch)
    spark(ctx, scratch[0], scratch[1], scratch[0] - tailScratch[0], scratch[1] - tailScratch[1], power, dir ? colorA : colorB)
  }
}

export function paint(ctx, view, cores, t, state, pulses, cursor = null) {
  const colors = palettes[state.palette]
  const wake = state.paused ? null : cursor
  ctx.globalCompositeOperation = 'source-over'
  ctx.globalAlpha = 1
  ctx.fillStyle = '#060710'
  ctx.fillRect(0, 0, view.w, view.h)
  ctx.save()
  ctx.translate(-view.x, -view.y)
  ctx.globalCompositeOperation = 'lighter'
  sky(ctx, view)
  const waves = pulses.map(p => ({ x: p.x, y: p.y, radius: (t - p.start) * 410, gain: clamp(1 - (t - p.start) / 3, 0, 1) }))
  for (const w of waves) {
    ctx.globalAlpha = w.gain * .38
    ctx.strokeStyle = '#c3d6ff'
    ctx.lineWidth = 1.2
    ctx.beginPath()
    ctx.arc(w.x, w.y, Math.max(0, w.radius), 0, tau)
    ctx.stroke()
  }
  const edges = links(cores)
  const neighbors = Array.from({ length: cores.length }, () => [])
  for (const [i, j] of edges) {
    current(ctx, cores[i], cores[j], t, state.mode, colors, waves, wake)
    neighbors[i].push(j)
    neighbors[j].push(i)
  }
  cores.forEach((core, i) => {
    let best = null
    for (const j of neighbors[i]) {
      const info = connection(core, cores[j])
      if (!best || info.strength > best.strength ||
          (info.strength === best.strength && (info.distance < best.distance ||
          (info.distance === best.distance && j < best.j)))) {
        best = { j, strength: info.strength, distance: info.distance }
      }
    }
    const angle = best ? Math.atan2(cores[best.j].y - core.y, cores[best.j].x - core.x) : 0
    vortex(ctx, core, angle, t, state.mode, colors[core.color % colors.length], best ? best.strength : 0, waves, wake)
  })
  ctx.restore()
}
