import { fileURLToPath } from 'node:url'
import { once } from 'node:events'
import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { chromium } from 'playwright-core'
import { serve } from '../scripts/serve.js'
import { layout } from '../site/world.js'

const browser = await chromium.launch({ channel: 'chrome', args: ['--screen-info={800x600}'] })
const server = serve('dist', 0, '/tidal/')
await once(server, 'listening')
const url = 'http://127.0.0.1:' + server.address().port + '/tidal/'
const errors = []
const results = new URL('../test-results/', import.meta.url)
await mkdir(results, { recursive: true })
const shot = (page, name) => page.screenshot({ path: fileURLToPath(new URL(name + '.png', results)) })
const view = page => page.evaluate(async () => {
  const { viewport } = await import('./world.js')
  return viewport(window)
})
const status = (page, label) => page.waitForFunction(text => document.querySelector('#status').textContent === text, label)
const frame = page => page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))))
const sample = (page, box) => page.evaluate(({ x, y, w, h }) => {
  // Keep repeated pixel reads from changing Chrome's renderer on just one page.
  const ctx = new OffscreenCanvas(w, h).getContext('2d', { willReadFrequently: true })
  ctx.drawImage(document.querySelector('canvas'), -x, -y)
  const pixels = ctx.getImageData(0, 0, w, h).data
  const data = []
  for (let i = 0; i < pixels.length; i += 28) data.push(pixels[i], pixels[i + 1], pixels[i + 2])
  return data
}, box)

async function compare(a, b) {
  await Promise.all([frame(a), frame(b)])
  const [u, v] = await Promise.all([view(a), view(b)])
  const x = Math.max(u.x, v.x), y = Math.max(u.y, v.y)
  const w = Math.min(u.x + u.w, v.x + v.w) - x
  const h = Math.min(u.y + u.h, v.y + v.h) - y
  assert.ok(w > 100 && h > 100)
  const grab = (page, origin) => sample(page, { x: x - origin.x, y: y - origin.y, w, h })
  const [p, q] = await Promise.all([grab(a, u), grab(b, v)])
  const delta = p.reduce((sum, value, i) => sum + Math.abs(value - q[i]), 0) / p.length
  console.log('Overlap', { w, h, meanChannelError: delta })
  assert.ok(Math.max(...p.slice(0, 90000)) > 150, 'visible field')
  assert.ok(delta < 1, 'aligned field')
  return p
}

async function popup(page, expected = '2 linked') {
  const [other] = await Promise.all([page.waitForEvent('popup'), page.click('#open')])
  await Promise.all([page, other].map(p => status(p, expected)))
  return other
}

async function checkLayout(page) {
  const report = await page.evaluate(() => {
    const overflowX = document.documentElement.scrollWidth > window.innerWidth
    const boxes = els => els.filter(el => el.offsetParent !== null).map(el => {
      const r = el.getBoundingClientRect()
      return { id: el.id || el.textContent.trim(), l: r.left, r: r.right, t: r.top, b: r.bottom }
    })
    const overlap = list => {
      for (let i = 0; i < list.length; i++) {
        for (let j = i + 1; j < list.length; j++) {
          const a = list[i], b = list[j]
          if (a.l < b.r - 1 && a.r > b.l + 1 && a.t < b.b - 1 && a.b > b.t + 1) return [a.id, b.id]
        }
      }
      return null
    }
    const headerItems = boxes([...document.querySelectorAll('header h1, header #status, header nav button')])
    const footerItems = boxes([...document.querySelectorAll('footer #palette, footer .center, footer .tools')])
    const toolItems = boxes([...document.querySelectorAll('footer .tools button')])
    const outOfBounds = [...headerItems, ...footerItems].find(b => b.l < 0 || b.r > window.innerWidth + .5) || null
    return {
      overflowX,
      headerOverlap: overlap(headerItems),
      footerOverlap: overlap(footerItems),
      toolOverlap: overlap(toolItems),
      outOfBounds
    }
  })
  assert.equal(report.overflowX, false, 'no horizontal overflow')
  assert.equal(report.headerOverlap, null, 'no header overlap')
  assert.equal(report.footerOverlap, null, 'no footer overlap')
  assert.equal(report.toolOverlap, null, 'no tools overlap')
  assert.equal(report.outOfBounds, null, 'controls stay within viewport')
}

async function context(options) {
  const c = await browser.newContext(options)
  c.setDefaultTimeout(6500)
  c.on('weberror', err => errors.push(err.error().message))
  c.on('response', res => { if (!res.ok()) errors.push(res.url()) })
  return c
}

try {
  const c = await context({ viewport: null })
  const page = await c.newPage()
  await page.goto(url)
  await status(page, 'Solo')
  await page.click('#pause')
  await page.waitForSelector('[aria-label="Play motion"]')
  const solo = await view(page)
  const [a] = layout([{ id: 'a', view: solo, pins: [] }])
  await page.mouse.move(a.x - solo.x, a.y - solo.y)
  await page.mouse.down()
  await page.mouse.move(160, 160, { steps: 4 })
  await page.mouse.up()
  await frame(page)
  assert.ok((await sample(page, { x: 160, y: 160, w: 1, h: 1 })).every(v => v > 248))
  await page.click('#reset')
  const other = await popup(page)
  await other.waitForSelector('[aria-label="Play motion"]')
  await other.evaluate(() => window.resizeTo(500, 485))
  await other.waitForFunction(() => outerWidth === 500)
  const old = await view(other)
  await compare(page, other)
  const region = { x: 100, y: 100, w: 450, h: 220 }
  const before = await sample(page, region)
  await other.evaluate(() => window.moveTo(48, 64))
  await other.waitForFunction(x => screenX !== x, old.x)
  await frame(other)
  await frame(page)
  console.log('Popup moved', old, await view(other))
  const after = await sample(page, region)
  assert.ok(after.some((v, i) => Math.abs(before[i] - v) > 70))
  await compare(page, other)
  await other.click('button[title="Lagoon"]')
  await page.waitForSelector('button[title="Lagoon"][aria-pressed=true]')
  await page.click('button:text("Braid")')
  await other.waitForSelector('button:text("Braid")[aria-pressed=true]')
  await compare(page, other)
  // A pulse emitted in the popup reaches both views at the same world location.
  await other.click('#pause')
  await page.waitForSelector('[aria-label="Pause motion"]')
  await other.mouse.click(180, 160)
  await other.click('#pause')
  await page.waitForSelector('[aria-label="Play motion"]')
  await compare(page, other)
  // Moving mouse on a paused canvas leaves cursor wake completely inactive.
  const pausedSnap = await sample(page, region)
  await page.mouse.move(220, 200)
  await frame(page)
  assert.deepEqual(await sample(page, region), pausedSnap)
  // Third linked window uses smart topology and 4-color palette while staying deterministic.
  const third = await popup(page, '3 linked')
  await status(other, '3 linked')
  await third.waitForSelector('[aria-label="Play motion"]')
  await compare(page, third)
  await third.close()
  await Promise.all([page, other].map(p => status(p, '2 linked')))
  await other.close()
  await status(page, 'Solo')
  const reopened = await popup(page)
  await reopened.waitForSelector('button:text("Braid")[aria-pressed=true]')
  await page.close()
  await status(reopened, 'Solo')
  // Sound toggle and M shortcut
  await reopened.click('#sound')
  await reopened.waitForSelector('#sound[aria-pressed="true"]')
  await reopened.keyboard.press('m')
  await reopened.waitForSelector('#sound[aria-pressed="false"]')
  // Global keyboard shortcuts and dialog guard
  await reopened.keyboard.press('3')
  await reopened.waitForSelector('button:text("Bloom")[aria-pressed=true]')
  await reopened.keyboard.press('c')
  await reopened.waitForSelector('button[title="Solar"][aria-pressed=true]')
  const [download] = await Promise.all([reopened.waitForEvent('download'), reopened.click('#capture')])
  assert.equal(download.suggestedFilename(), 'tidal-bloom-solar.png')
  await reopened.keyboard.press('p')
  await reopened.waitForSelector('[aria-label="Pause motion"]')
  await reopened.keyboard.press('p')
  await reopened.waitForSelector('[aria-label="Play motion"]')
  await reopened.keyboard.press('?')
  await reopened.waitForSelector('dialog[open]')
  await reopened.keyboard.press('c')
  await reopened.waitForSelector('button[title="Solar"][aria-pressed=true]')
  await reopened.keyboard.press('Escape')
  await reopened.waitForSelector('dialog', { state: 'hidden' })
  // Canvas-focused Shift+ArrowUp calibration and #reset
  await frame(reopened)
  const beforeCalib = await sample(reopened, region)
  await reopened.locator('canvas').focus()
  await reopened.keyboard.press('Shift+ArrowUp')
  await frame(reopened)
  assert.ok((await sample(reopened, region)).some((v, i) => v !== beforeCalib[i]))
  await reopened.click('#reset')
  await frame(reopened)
  assert.deepEqual(await sample(reopened, region), beforeCalib)
  // R shortcut also resets calibration and positions
  await reopened.locator('canvas').focus()
  await reopened.keyboard.press('Shift+ArrowDown')
  await frame(reopened)
  assert.ok((await sample(reopened, region)).some((v, i) => v !== beforeCalib[i]))
  await reopened.keyboard.press('r')
  await frame(reopened)
  assert.deepEqual(await sample(reopened, region), beforeCalib)
  await c.close()

  const mobile = await context({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, reducedMotion: 'reduce', hasTouch: true })
  await mobile.addInitScript(() => { window.open = () => null })
  const phone = await mobile.newPage()
  await phone.goto(url)
  await phone.waitForSelector('[aria-label="Play motion"]')
  await frame(phone)
  await checkLayout(phone)
  const frozen = await sample(phone, region)
  await frame(phone)
  assert.deepEqual(await sample(phone, region), frozen)
  assert.equal(await phone.locator('canvas').evaluate(canvas => canvas.width), 780)
  await shot(phone, 'mobile')
  await phone.setViewportSize({ width: 365, height: 667 })
  await phone.waitForFunction(() => document.querySelector('canvas').width === 730)
  await checkLayout(phone)
  await phone.setViewportSize({ width: 390, height: 844 })
  await phone.waitForFunction(() => document.querySelector('canvas').width === 780)
  await phone.tap('#open')
  await phone.waitForSelector('aside:has-text("Popup blocked")')
  await phone.tap('aside button')
  await phone.tap('button:text("Bloom")')
  await phone.tap('#pause')
  await phone.touchscreen.tap(130, 320)
  await frame(phone)
  assert.ok((await sample(phone, region)).some((v, i) => v !== frozen[i]))
  await phone.setViewportSize({ width: 844, height: 390 })
  await phone.waitForFunction(() => document.querySelector('canvas').width === 1688)
  await checkLayout(phone)
  await shot(phone, 'landscape')
  await mobile.close()

  // Two real windows on a larger virtual desktop. Match the top of each canvas.
  const large = await chromium.launch({ channel: 'chrome', args: ['--screen-info={1600x1000}'] })
  try {
    const pair = await large.newContext({ viewport: null, reducedMotion: 'reduce' })
    pair.setDefaultTimeout(6500)
    const left = await pair.newPage()
    await left.goto(url)
    const session = await pair.newCDPSession(left)
    const { windowId } = await session.send('Browser.getWindowForTarget')
    await session.send('Browser.setWindowBounds', { windowId,
      bounds: { left: 10, top: 25, width: 650, height: 760 } })
    const right = await popup(left)
    const origin = await view(left)
    await right.evaluate(({ w, h }) => {
      resizeTo(w + outerWidth - innerWidth, h + outerHeight - innerHeight)
    }, origin)
    await right.waitForFunction(({ w, h }) => innerWidth === w && innerHeight === h, origin)
    await right.evaluate(({ x, y, w }) => {
      moveTo(x + w + 5, y - (outerHeight - innerHeight))
    }, origin)
    await frame(right)
    await frame(left)
    const dest = await view(right)
    console.log('Side by side', origin, dest)
    assert.equal(dest.x - origin.x, origin.w + 5)
    assert.equal(dest.y, origin.y)
    await left.mouse.move(8, 160)
    await shot(left, 'left')
    await shot(right, 'right')
    await pair.close()
  } finally {
    await large.close()
  }

  const desktop = await context({ viewport: { width: 1280, height: 800 } })
  const wide = await desktop.newPage()
  await wide.goto(url)
  await frame(wide)
  await checkLayout(wide)
  await shot(wide, 'solo')
  for (const [w, h] of [[731, 700], [730, 700], [630, 500], [500, 500]]) {
    await wide.setViewportSize({ width: w, height: h })
    await frame(wide)
    await checkLayout(wide)
  }
  await wide.setViewportSize({ width: 1280, height: 800 })
  await frame(wide)
  await wide.click('button:text("Bloom")')
  await wide.mouse.move(5, 180)
  await shot(wide, 'bloom')
  await wide.click('button:text("Orbit")')
  for (const [from, to] of [[364, 562], [916, 718]]) {
    await wide.mouse.move(from, from < 640 ? 431 : 333)
    await wide.mouse.down()
    await wide.mouse.move(to, from < 640 ? 425 : 340, { steps: 6 })
    await wide.mouse.up()
  }
  await wide.mouse.move(1, 200)
  await frame(wide)
  await shot(wide, 'ring')
  await desktop.close()
  assert.deepEqual(errors, [])
  console.log('Browser checks passed')
} finally {
  server.close()
  await browser.close()
}
