const chimes = [440, 493.88, 554.37, 659.25, 880]

export function createAudio() {
  let ctx, master, filter, fifthGain
  let enabled = false
  let suspendedTimer
  let chimeStep = 0
  let lastActive = null

  function init() {
    if (ctx) return true
    const Ctor = globalThis.AudioContext || globalThis.webkitAudioContext
    if (!Ctor) return false
    try {
      ctx = new Ctor()
      master = ctx.createGain()
      master.gain.value = 0
      master.connect(ctx.destination)

      filter = ctx.createBiquadFilter()
      filter.type = 'lowpass'
      filter.frequency.value = 220
      filter.Q.value = .7
      filter.connect(master)

      const addVoice = (type, freq, level) => {
        const osc = ctx.createOscillator()
        const gain = ctx.createGain()
        osc.type = type
        osc.frequency.value = freq
        gain.gain.value = level
        osc.connect(gain)
        gain.connect(filter)
        osc.start()
        return gain
      }

      addVoice('sine', 110, .38)
      addVoice('triangle', 110.35, .16)
      fifthGain = addVoice('sine', 165, .02)
      return true
    } catch {
      ctx = undefined
      return false
    }
  }

  function setPower(active) {
    if (!ctx || active === lastActive) return
    lastActive = active
    clearTimeout(suspendedTimer)
    const now = ctx.currentTime
    if (active) {
      if (ctx.state === 'suspended') ctx.resume().catch(() => {})
      master.gain.setTargetAtTime(.16, now, .14)
    } else {
      master.gain.setTargetAtTime(0, now, .07)
      suspendedTimer = setTimeout(() => {
        if (!lastActive && ctx?.state === 'running') ctx.suspend().catch(() => {})
      }, 280)
    }
  }

  return {
    get enabled() { return enabled },
    toggle(active = true) {
      enabled = !enabled
      if (enabled && !init()) enabled = false
      setPower(enabled && active)
      return enabled
    },
    sync({ strength = 0, proximity = 0, paused = false, hidden = false }) {
      if (!ctx) return
      const active = enabled && !paused && !hidden
      setPower(active)
      if (!active) return
      const now = ctx.currentTime
      filter.frequency.setTargetAtTime(190 + strength * 340 + proximity * 520, now, .12)
      fifthGain.gain.setTargetAtTime(.015 + strength * .08 + proximity * .11, now, .12)
    },
    pulse(paused = false, hidden = false) {
      if (!enabled || paused || hidden || !ctx) return
      if (ctx.state === 'suspended') ctx.resume().catch(() => {})
      const now = ctx.currentTime
      const freq = chimes[chimeStep++ % chimes.length]
      const env = ctx.createGain()
      env.gain.setValueAtTime(.0001, now)
      env.gain.linearRampToValueAtTime(.32, now + .018)
      env.gain.exponentialRampToValueAtTime(.0001, now + 1.35)
      env.connect(master)

      const a = ctx.createOscillator()
      const b = ctx.createOscillator()
      a.type = 'sine'
      b.type = 'triangle'
      a.frequency.value = freq
      b.frequency.value = freq * 1.5
      const bGain = ctx.createGain()
      bGain.gain.value = .25
      a.connect(env)
      b.connect(bGain)
      bGain.connect(env)
      a.start(now)
      b.start(now)
      a.stop(now + 1.4)
      b.stop(now + 1.4)
      a.onended = () => {
        a.disconnect()
        b.disconnect()
        bGain.disconnect()
        env.disconnect()
      }
    }
  }
}
