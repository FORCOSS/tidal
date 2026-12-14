import test from 'node:test'
import assert from 'node:assert/strict'
import { layout, viewport, connection, prune, phase, newer, lifetime } from '../site/world.js'

const windowAt = (id, x, y = 0, w = 640, h = 700) => ({ id, view: { x, y, w, h }, pins: [] })

test('desktop coordinates account for chrome, negative origins and CSS pixels', () => {
  const view = viewport({ innerWidth: 700, innerHeight: 600, outerWidth: 704, outerHeight: 680,
    screenX: -750, screenY: 20, devicePixelRatio: 2 })
  assert.deepEqual(view, { x: -748, y: 98, w: 700, h: 600 })
})

test('solo gives two reachable cores on a single screen', () => {
  for (const [w, h] of [[320, 568], [390, 844], [540, 380], [1440, 900]]) {
    const [a, b] = layout([windowAt('a', 0, 0, w, h)])
    assert.ok(a.x > 0 && b.x < w && a.y < h - 100 && b.y > 55)
    assert.ok(connection(a, b).distance > 68)
  }
})

test('peers agree on ordering and a closer window intensifies the stream', () => {
  const left = windowAt('a', -300)
  const right = windowAt('b', 500)
  const far = layout([left, right])
  assert.deepEqual(layout([right, left]), far)
  right.view.x -= 480
  const near = layout([left, right])
  assert.equal(near[1].x, far[1].x - 480)
  assert.ok(connection(...near).strength > connection(...far).strength)
  right.view.x = left.view.x
  assert.equal(connection(...layout([left, right])).strength, 1)
})

test('drag anchors scale with resize and survive switching back to solo', () => {
  const win = windowAt('a', 5)
  win.pins[0] = { x: .25, y: .5 }
  win.pins[2] = { x: .6, y: .4 }
  assert.equal(layout([win, windowAt('b', 0)])[0].x, 389)
  win.view.w = 800
  assert.equal(layout([win])[0].x, 205)
})

test('only stale peers expire', () => {
  const peers = new Map([['a', { seen: 1 }], ['b', { seen: 2 }]])
  prune(peers, lifetime + 2)
  assert.deepEqual([...peers.keys()], ['b'])
})

test('pause freezes phase and a new peer cannot reset a running clock', () => {
  const a = { time: 4, epoch: 1000, version: 0, author: 'a' }
  const b = { ...a, author: 'b' }
  assert.equal(phase(a, 3000), 6)
  assert.equal(phase({ ...a, paused: true }, 3000), 4)
  assert.equal(newer(b, a), false)
  assert.equal(newer({ ...b, version: 1 }, a), true)
  assert.equal(newer({ ...b, version: 2 }, { ...a, version: 2 }), true)
})
