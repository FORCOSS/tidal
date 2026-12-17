import { createAudio } from './audio.js'
import { palettes, paint } from './field.js'
import { clamp, connection, layout, links, newer, phase, prune, viewport } from './world.js'

const $ = selector => document.querySelector(selector)
const canvas = $('canvas')
const ctx = canvas.getContext('2d', { alpha: false })
const dialog = $('dialog')
const notice = $('#notice')
const patterns = [...document.querySelectorAll('#patterns button')]
const swatches = [...document.querySelectorAll('#palette button')]
for (const svg of document.querySelectorAll('svg')) svg.setAttribute('viewBox', '0 0 24 24')

const id = Date.now() + '-' + Math.random().toString(36).slice(2)
let chromeOffsetY = 0
const self = { id, view: viewport(window, chromeOffsetY), pins: [] }
const peers = new Map()
const reduced = matchMedia('(prefers-reduced-motion: reduce)')
const audio = createAudio()
let state = { author: id, version: 0, mode: 0, palette: 0, paused: reduced.matches, epoch: Date.now(), time: 0 }
let pulses = [], cores = [], dirty = true, lastDraw = 0, dpr = 0, selected = 0, drag
let pointer = null
let bus, active = true
let count = 0

function inform(message) {
  $('#notice span').textContent = message
  notice.hidden = false
}
$('aside button').onclick = () => { notice.hidden = true }
$('#help').onclick = () => dialog.showModal()
$('dialog button').onclick = () => dialog.close()

function send(kind, extra = {}) {
  bus?.postMessage({ kind, self, state, ...extra })
}

function syncAudio() {
  if (!audio.enabled) return
  let strength = 0, proximity = 0
  for (const [i, j] of links(cores)) {
    const info = connection(cores[i], cores[j])
    if (info.strength > strength) strength = info.strength
    const prox = clamp(1.6 - info.distance / info.scale, 0, 1)
    if (prox > proximity) proximity = prox
  }
  audio.sync({ strength, proximity, paused: state.paused, hidden: document.hidden })
}

function update(patch) {
  state = { ...state, version: state.version + 1, author: id, ...patch }
  controls()
  send('sync')
}

function controls() {
  dirty = true
  if (state.paused) pointer = null
  const label = state.paused ? 'Play motion' : 'Pause motion'
  const button = $('#pause')
  button.title = button.ariaLabel = label
  button.innerHTML = '<svg viewBox="0 0 24 24">' + (state.paused
    ? '<path d="M7 5v14l12-7Z" fill="currentColor"/>'
    : '<path d="M9 6v12m6-12v12" stroke-width="3.3"/>') + '</svg>'
  patterns.forEach((b, i) => b.ariaPressed = String(i === state.mode))
  swatches.forEach((b, i) => b.ariaPressed = String(i === state.palette))
  $('#hint').textContent = state.paused ? 'Motion paused · Drag a core or press play' :
    peers.size ? 'Move the windows closer or drag your core' :
    matchMedia('(pointer: coarse)').matches ? 'Drag a core or tap anywhere to pulse' : 'Drag a core or click anywhere to pulse'
  $('#status').textContent = !peers.size ? 'Solo' : peers.size + 1 + ' linked'
  syncAudio()
}

function pause(paused) {
  const epoch = Date.now()
  update({ paused, time: phase(state, epoch), epoch })
}
$('#pause').onclick = () => pause(!state.paused)
reduced.onchange = () => { if (reduced.matches) pause(true) }
patterns.forEach((b, mode) => b.onclick = () => update({ mode }))
swatches.forEach((b, palette) => {
  b.style.setProperty('--a', palettes[palette][0])
  b.style.setProperty('--b', palettes[palette][1])
  b.onclick = () => update({ palette })
})

function toggleSound() {
  const on = audio.toggle(!state.paused && !document.hidden)
  const button = $('#sound')
  button.ariaPressed = String(on)
  button.title = button.ariaLabel = on ? 'Mute sound' : 'Turn sound on'
  button.innerHTML = '<svg viewBox="0 0 24 24"><path d="M11 5 6 9H3v6h3l5 4Z"/>' + (on
    ? '<path d="M15.5 8.5a5 5 0 0 1 0 7m3-9.5a8.5 8.5 0 0 1 0 12"/>'
    : '<path d="m16 9.5 4 5m0-5-4 5"/>') + '</svg>'
  syncAudio()
}
$('#sound').onclick = toggleSound

function reset(local = false) {
  self.pins = []
  pulses = []
  if (local) {
    chromeOffsetY = 0
    self.view = viewport(window, 0)
  }
  dirty = true
}
$('#reset').onclick = () => { reset(true); send('reset') }

function capture() {
  if (dirty) {
    const view = viewport(window, chromeOffsetY)
    cores = layout([self, ...peers.values()])
    const t = phase(state, Date.now())
    paint(ctx, view, cores, t, state, pulses, state.paused ? null : pointer)
    dirty = false
  }
  const pattern = ['orbit', 'braid', 'bloom'][state.mode] || 'orbit'
  const palette = ['dusk', 'lagoon', 'solar'][state.palette] || 'dusk'
  const link = document.createElement('a')
  link.download = `tidal-${pattern}-${palette}.png`
  link.href = canvas.toDataURL('image/png')
  document.body.append(link)
  link.click()
  link.remove()
}
$('#capture').onclick = capture

$('#expand').hidden = !document.fullscreenEnabled
$('#expand').onclick = async () => {
  try {
    if (document.fullscreenElement) await document.exitFullscreen()
    else await document.documentElement.requestFullscreen()
  } catch { inform('Full screen is unavailable in this browser.') }
}
document.onfullscreenchange = () => {
  $('#expand').title = $('#expand').ariaLabel = document.fullscreenElement ? 'Exit full screen' : 'Full screen'
}

function join() {
  active = true
  try {
    bus = new BroadcastChannel('tidal-v1:' + new URL('.', location.href).pathname)
  } catch {
    inform('Window linking is unavailable here. You can still play in solo.')
    return
  }
  bus.onmessage = ({ data }) => {
    const { self: other, kind, state: remote } = data
    if (kind === 'bye') {
      peers.delete(other.id)
    } else {
      peers.set(other.id, { ...other, seen: Date.now() })
      if (newer(remote, state)) {
        state = remote
        controls()
      }
      if (kind === 'hello') send('sync')
      if (kind === 'pulse') {
        pulses = [...pulses.slice(-5), data.pulse]
        audio.pulse(state.paused, document.hidden)
      }
      if (kind === 'reset') { reset(false); send('sync') }
    }
    dirty = true
  }
  send('hello')
}

window.addEventListener('pagehide', () => {
  active = false
  send('bye')
  bus?.close()
  bus = undefined
  peers.clear()
})
window.addEventListener('pageshow', event => { if (event.persisted) join() })
setInterval(() => {
  prune(peers, Date.now())
  send('sync')
}, 250)
window.addEventListener('focus', () => {
  self.view = viewport(window, chromeOffsetY)
  send('sync')
})
window.addEventListener('blur', () => { pointer = null })
window.addEventListener('resize', () => {
  self.view = viewport(window, chromeOffsetY)
  dirty = true
  send('sync')
})
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) {
    self.view = viewport(window, chromeOffsetY)
    dirty = true
  }
  send('sync')
  syncAudio()
})

$('#open').onclick = () => {
  if (!bus) return inform('This browser cannot link windows. Try a current desktop browser.')
  const w = Math.min(640, Math.round(screen.availWidth * .46))
  const h = Math.min(760, Math.round(screen.availHeight * .8))
  const leftEdge = screen.availLeft || 0
  const right = screenX + outerWidth / 2 <= leftEdge + screen.availWidth / 2
  const left = leftEdge + (right ? screen.availWidth - w - 24 : 24)
  const top = (screen.availTop || 0) + Math.round((screen.availHeight - h) / 2)
  const features = ['popup', 'width=' + w, 'height=' + h, 'left=' + left, 'top=' + top]
  let popup
  try {
    popup = window.open(location.href, '_blank', features.join(','))
  } catch {
    // Embedded browsers may throw instead of returning null.
    popup = null
  }
  if (!popup) return inform('Popup blocked. Duplicate this tab and drag it into its own window, or allow popups and try again. Solo still works.')
  notice.hidden = true
}

function move(slot, x, y) {
  const { w, h } = self.view
  self.pins[slot] = { x: clamp(x / w, .05, .95), y: clamp(y / h, .09, .89) }
  dirty = true
  send('sync')
}
function pulse(x, y) {
  if (state.paused) return inform('Motion is paused. Press play to send a pulse.')
  const pulse = { x, y, start: phase(state, Date.now()) }
  pulses = [...pulses.slice(-5), pulse]
  dirty = true
  audio.pulse(state.paused, document.hidden)
  send('pulse', { pulse })
}
function hit(event) {
  const { x, y } = self.view
  return cores.find(c => c.id === id && Math.hypot(event.clientX + x - c.x, event.clientY + y - c.y) < Math.max(34, c.size * .53))
}
canvas.onpointerdown = event => {
  if (!event.isPrimary || event.button || drag) return
  const core = hit(event)
  if (!core) return pulse(self.view.x + event.clientX, self.view.y + event.clientY)
  canvas.setPointerCapture(event.pointerId)
  selected = core.slot
  drag = { dx: core.x - self.view.x - event.clientX, dy: core.y - self.view.y - event.clientY }
  canvas.style.cursor = 'grabbing'
}
canvas.onpointermove = event => {
  if (!event.isPrimary) return
  if (drag) move(selected, event.clientX + drag.dx, event.clientY + drag.dy)
  else canvas.style.cursor = hit(event) ? 'grab' : 'crosshair'
  if (!state.paused) {
    pointer = { x: self.view.x + event.clientX, y: self.view.y + event.clientY }
    dirty = true
  }
}
canvas.onpointerup = event => {
  if (event.pointerType === 'touch') pointer = null
}
canvas.onpointerleave = () => { pointer = null; dirty = true }
canvas.onpointercancel = () => { pointer = null; dirty = true }
canvas.onlostpointercapture = () => { drag = undefined; canvas.style.cursor = 'crosshair' }

canvas.onkeydown = event => {
  if (dialog.open) return
  const core = cores.find(c => c.id === id && c.slot === selected)
  if (!core) return
  if (event.shiftKey && (event.key === 'ArrowUp' || event.key === 'ArrowDown')) {
    event.preventDefault()
    chromeOffsetY += event.key === 'ArrowUp' ? -4 : 4
    self.view = viewport(window, chromeOffsetY)
    dirty = true
    send('sync')
    return
  }
  const { x, y } = self.view
  if (event.code === 'Space') {
    event.preventDefault()
    pulse(core.x, core.y)
  }
  if (event.code === 'KeyX' && !peers.size) selected = 1 - selected
  const delta = { ArrowLeft: [-12, 0], ArrowRight: [12, 0], ArrowDown: [0, 12], ArrowUp: [0, -12] }[event.key]
  if (delta && !event.shiftKey) {
    event.preventDefault()
    move(selected, core.x - x + delta[0], core.y - y + delta[1])
  }
}

window.addEventListener('keydown', event => {
  if (dialog.open || event.metaKey || event.ctrlKey || event.altKey) return
  if (event.key === '?') {
    event.preventDefault()
    dialog.showModal()
    return
  }
  if (event.shiftKey || event.repeat) return
  const key = event.key.toLowerCase()
  if (key === 'p') pause(!state.paused)
  else if (key === '1' || key === '2' || key === '3') update({ mode: Number(key) - 1 })
  else if (key === 'c') update({ palette: (state.palette + 1) % palettes.length })
  else if (key === 'r') { reset(true); send('reset') }
  else if (key === 'f' && document.fullscreenEnabled) $('#expand').click()
  else if (key === 'm') toggleSound()
})

function frame(now) {
  requestAnimationFrame(frame)
  if (!active) return
  const view = viewport(window, chromeOffsetY)
  const ratio = Math.min(devicePixelRatio, 2.5)
  const cw = Math.round(view.w * ratio), ch = Math.round(view.h * ratio)
  if (ratio !== dpr || canvas.width !== cw || canvas.height !== ch) {
    dpr = ratio
    canvas.width = cw
    canvas.height = ch
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
    dirty = true
  }
  if (Object.keys(view).some(k => self.view[k] !== view[k])) {
    self.view = view
    dirty = true
    send('sync')
  }
  if (count !== peers.size) {
    count = peers.size
    drag = undefined
    selected = count ? 2 : 0
    controls()
  }
  if (!dirty && (state.paused || now - lastDraw < 1000 / 61)) return
  lastDraw = now
  dirty = false
  cores = layout([self, ...peers.values()])
  syncAudio()
  const t = phase(state, Date.now())
  pulses = pulses.filter(p => t - p.start < 3)
  paint(ctx, view, cores, t, state, pulses, state.paused ? null : pointer)
}
controls()
join()
requestAnimationFrame(frame)
