export const lifetime = 5000
export const clamp = (x, a, b) => Math.min(b, Math.max(a, x))

// Browser chrome is not exposed directly. Assume symmetric borders and a top toolbar.
export function viewport(win, offsetY = 0) {
  const w = win.innerWidth, h = win.innerHeight
  const border = Math.max(0, (win.outerWidth - w) / 2)
  return { x: win.screenX + border, y: win.screenY + Math.max(0, win.outerHeight - h - border) + offsetY, w, h }
}

export function prune(peers, now) {
  for (const [id, peer] of peers) if (now - peer.seen > lifetime) peers.delete(id)
}

export function layout(windows) {
  const sorted = [...windows].sort((a, b) => a.id.localeCompare(b.id))
  const solo = sorted.length === 1
  return (solo ? [sorted[0], sorted[0]] : sorted).map(({ id, view, pins }, i) => {
    const { x, y, w, h } = view
    const portrait = h > w * 1.12
    const side = i ? 1 : -1
    const top = h <= 540 ? 58 : 78
    const bottom = h <= 540 ? 60 : w <= 730 ? 166 : 114
    const available = Math.max(60, h - top - bottom)
    const span = Math.min(w * .43, available * .94)
    const slot = solo ? i : 2
    const pin = pins[slot]
    const dx = solo ? side * (portrait ? w * .137 : span * .5) : 0
    const dy = solo ? -side * (portrait ? available * .225 : span * .09) : 0
    const size = solo ? (portrait ? Math.min(w * .36, available * .23) : span * .395)
                      : Math.min(w * .29, available * .36)
    return {
      id, slot, x: x + (pin ? pin.x * w : w / 2 + dx),
      y: y + (pin ? pin.y * h : top + available / 2 + dy), size, color: i % 4
    }
  })
}

export function connection(a, b) {
  const distance = Math.hypot(a.x - b.x, a.y - b.y)
  const scale = (a.size + b.size) / 2
  const strength = clamp(1.48 - distance / (scale * 4.8), .08, 1)
  return { distance, strength, scale }
}

/** Deterministic MST (Kruskal) plus close neighbor links, capped at cores.length + 2. */
export function links(cores) {
  const n = cores.length
  if (n <= 1) return []
  if (n === 2) return [[0, 1]]
  const pairs = []
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      const { distance, scale } = connection(cores[i], cores[j])
      pairs.push({ i, j, distance, scale })
    }
  }
  pairs.sort((a, b) => a.distance - b.distance || a.i - b.i || a.j - b.j)
  const parent = Array.from({ length: n }, (_, i) => i)
  const find = x => (parent[x] === x ? x : (parent[x] = find(parent[x])))
  const result = []
  const used = new Set()
  for (let k = 0; k < pairs.length && result.length < n - 1; k++) {
    const { i, j } = pairs[k]
    const ri = find(i), rj = find(j)
    if (ri !== rj) {
      parent[ri] = rj
      result.push([i, j])
      used.add(k)
    }
  }
  const cap = n + 2
  for (let k = 0; k < pairs.length && result.length < cap; k++) {
    if (used.has(k)) continue
    const { i, j, distance, scale } = pairs[k]
    if (distance < scale * 3.4) result.push([i, j])
  }
  return result
}

export const phase = (state, now) => state.time + (state.paused ? 0 : (now - state.epoch) / 1000)

export function newer(a, b) {
  // The oldest untouched session owns the initial clock.
  if (!a.version && !b.version) return a.author < b.author
  return a.version > b.version || (a.version === b.version && a.author > b.author)
}
