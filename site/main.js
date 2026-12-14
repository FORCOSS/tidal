import { palettes, paint } from './field.js'
import { clamp, layout, newer, phase, prune, viewport } from './world.js'

const $ = selector => document.querySelector(selector)
const canvas = $('canvas')
const ctx = canvas.getContext('2d', { alpha: false })
const dialog = $('dialog')
const notice = $('#notice')
const patterns = [...document.querySelectorAll('#patterns button')]
const swatches = [...document.querySelectorAll('#palette button')]
for (const svg of document.querySelectorAll('svg')) svg.setAttribute('viewBox', '0 0 24 24')

const id = Date.now() + '-' + Math.random().toString(36).slice(2)
const self = { id, view: viewport(window), pins: [] }
const peers = new Map()
const reduced = matchMedia('(prefers-reduced-motion: reduce)')
let state = { author: id, version: 0, mode: 0, palette: 0, paused: reduced.matches, epoch: Date.now(), time: 0 }
let pulses = [], cores = [], dirty = true, lastDraw = 0, dpr = 0, selected = 0, drag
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

function update(patch) {
  state = { ...state, version: state.version + 1, author: id, ...patch }
  controls()
  send('sync')
}

function controls() {
  dirty = true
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
function reset() {
  self.pins = []
  pulses = []
  dirty = true
}
$('#reset').onclick = () => { reset(); send('reset') }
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
      if (kind === 'pulse') pulses = [...pulses.slice(-5), data.pulse]
      if (kind === 'reset') { reset(); send('sync') }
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
}, 900)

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
}
canvas.onlostpointercapture = () => { drag = undefined; canvas.style.cursor = 'crosshair' }
canvas.onkeydown = event => {
  const core = cores.find(c => c.id === id && c.slot === selected)
  if (!core) return
  const { x, y } = self.view
  if (event.code === 'Space') pulse(core.x, core.y)
  if (event.code === 'KeyX' && !peers.size) selected = 1 - selected
  const delta = { ArrowLeft: [-12, 0], ArrowRight: [12, 0], ArrowDown: [0, 12], ArrowUp: [0, -12] }[event.key]
  if (delta) move(selected, core.x - x + delta[0], core.y - y + delta[1])
}

function frame(now) {
  requestAnimationFrame(frame)
  if (!active) return
  const view = viewport(window)
  const ratio = Math.min(devicePixelRatio, 2.5)
  if (ratio !== dpr || view.w !== self.view.w || view.h !== self.view.h) {
    dpr = ratio
    canvas.width = Math.round(view.w * ratio)
    canvas.height = Math.round(view.h * ratio)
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
  const t = phase(state, Date.now())
  pulses = pulses.filter(p => t - p.start < 3)
  paint(ctx, view, cores, t, state, pulses)
}
controls()
join()
requestAnimationFrame(frame)
