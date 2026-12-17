import test from 'node:test'
import assert from 'node:assert/strict'
import { layout, links, viewport, connection, prune, phase, newer, lifetime } from '../site/world.js'

const windowAt = (id, x, y = 0, w = 640, h = 700) => ({ id, view: { x, y, w, h }, pins: [] })

test('desktop coordinates account for chrome, negative origins, CSS pixels and offsetY', () => {
  const view = viewport({ innerWidth: 700, innerHeight: 600, outerWidth: 704, outerHeight: 680,
    screenX: -750, screenY: 20, devicePixelRatio: 2 })
  assert.deepEqual(view, { x: -748, y: 98, w: 700, h: 600 })
  assert.deepEqual(viewport({ innerWidth: 700, innerHeight: 600, outerWidth: 704, outerHeight: 680,
    screenX: -750, screenY: 20 }, -12), { x: -748, y: 86, w: 700, h: 600 })
  assert.deepEqual(viewport({ innerWidth: 700, innerHeight: 600, outerWidth: 704, outerHeight: 680,
    screenX: -750, screenY: 20 }, 8), { x: -748, y: 106, w: 700, h: 600 })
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

test('layout assigns four-color cycling across solo and multi-window cores', () => {
  assert.deepEqual(layout([windowAt('a', 0)]).map(c => c.color), [0, 1])
  const five = ['a', 'b', 'c', 'd', 'e'].map((id, i) => windowAt(id, i * 200))
  assert.deepEqual(layout(five).map(c => c.color), [0, 1, 2, 3, 0])
})

test('links builds deterministic MST plus close pairs up to cores.length + 2', () => {
  assert.deepEqual(links([]), [])
  assert.deepEqual(links([{ x: 0, y: 0, size: 100 }]), [])
  assert.deepEqual(links([{ x: 0, y: 0, size: 100 }, { x: 300, y: 0, size: 100 }]), [[0, 1]])

  // Three far cores: only MST edges (2 edges)
  const far3 = [
    { x: 0, y: 0, size: 100 },
    { x: 400, y: 0, size: 100 },
    { x: 800, y: 0, size: 100 }
  ]
  assert.deepEqual(links(far3), [[0, 1], [1, 2]])

  // Three close cores: MST + 3rd edge since distance < scale * 3.4
  const close3 = [
    { x: 0, y: 0, size: 100 },
    { x: 200, y: 0, size: 100 },
    { x: 100, y: 150, size: 100 }
  ]
  assert.deepEqual(links(close3), [[0, 2], [1, 2], [0, 1]])

  // Four cores on a square of side 250, size 100: sides (250 < 340) connect, diagonals (353.5 > 340) do not
  const square4 = [
    { x: 0, y: 0, size: 100 },
    { x: 250, y: 0, size: 100 },
    { x: 0, y: 250, size: 100 },
    { x: 250, y: 250, size: 100 }
  ]
  const squareLinks = links(square4)
  assert.equal(squareLinks.length, 4)
  assert.deepEqual(squareLinks, [[0, 1], [0, 2], [1, 3], [2, 3]])

  // Tight cluster of 5 cores: capped at cores.length + 2 = 7 links
  const cluster5 = [
    { x: 0, y: 0, size: 200 },
    { x: 80, y: 0, size: 200 },
    { x: 0, y: 80, size: 200 },
    { x: 80, y: 80, size: 200 },
    { x: 40, y: 40, size: 200 }
  ]
  assert.equal(links(cluster5).length, 7)
})
