import './transitions.css'

// How long each new transition lasts, in seconds
export const FX_SECONDS = { photo: 3.5, voice: 3.7 }

// polaroids that drop onto the table: position in vw/vh, tilt, and when each lands
const SHOTS = [
  { src: '/card-memories.jpg', x: '-22vw', y: '-6vh', r: -12, d: 1.15 },
  { src: '/card-clock.jpg', x: '22vw', y: '-10vh', r: 9, d: 1.4 },
  { src: '/card-sand.jpg', x: '-10vw', y: '12vh', r: 6, d: 1.65 },
  { src: '/hero-sky.jpg', x: '14vw', y: '10vh', r: -7, d: 1.9 },
  { src: '/card-memories.jpg', x: '0vw', y: '0vh', r: -2, d: 2.15 },
]

// the photo transition: autofocus, shutter, polaroids developing, flash
export function PhotoFx() {
  return (
    <div className="fx fx-photo">
      <div className="px-vf">
        <span className="c tl" />
        <span className="c tr" />
        <span className="c bl" />
        <span className="c br" />
        <span className="af" />
        <div className="px-hud mono"><span>RAW</span><span>ISO 100</span><span>1/125</span></div>
      </div>
      <div className="px-table">
        {SHOTS.map((s, i) => (
          <div
            key={i}
            className="px-polaroid"
            style={{ '--x': s.x, '--y': s.y, '--r': s.r + 'deg', '--d': s.d + 's' }}
          >
            <img src={s.src} alt="" />
          </div>
        ))}
      </div>
      <div className="px-flash f1" />
      <div className="px-flash f2" />
      <div className="fx-hint mono">Developing your memories</div>
    </div>
  )
}

// the voice transition: a microphone starts recording, ripples, the spectrum rises and floods the screen
export function VoiceFx() {
  const bars = Array.from({ length: 56 }, (_, i) => ({
    h: 30 + Math.round(Math.abs(Math.sin(i * 1.9 + 1)) * 70),
    d: (i % 8) * 0.06,
    t: 0.6 + (i % 5) * 0.12,
  }))
  return (
    <div className="fx fx-voice">
      <div className="vx-rings"><i /><i /><i /><i /></div>
      <svg className="vx-mic" viewBox="0 0 120 160" aria-hidden="true">
        <defs>
          <linearGradient id="vxmicg" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#e7ecff" />
            <stop offset="1" stopColor="#8f7cff" />
          </linearGradient>
        </defs>
        <rect x="40" y="8" width="40" height="70" rx="20" fill="url(#vxmicg)" />
        <g stroke="#2a1f6b" strokeWidth="2" opacity="0.45">
          <line x1="40" y1="30" x2="80" y2="30" />
          <line x1="40" y1="42" x2="80" y2="42" />
          <line x1="40" y1="54" x2="80" y2="54" />
          <line x1="40" y1="66" x2="80" y2="66" />
        </g>
        <path d="M26 66 a34 34 0 0 0 68 0" fill="none" stroke="#c9d3ff" strokeWidth="5" strokeLinecap="round" />
        <line x1="60" y1="100" x2="60" y2="134" stroke="#c9d3ff" strokeWidth="5" strokeLinecap="round" />
        <line x1="38" y1="138" x2="82" y2="138" stroke="#c9d3ff" strokeWidth="5" strokeLinecap="round" />
      </svg>
      <div className="vx-bars">
        {bars.map((b, i) => (
          <i key={i} style={{ '--h': b.h + '%', '--d': b.d + 's', '--t': b.t + 's' }} />
        ))}
      </div>
      <div className="vx-rec mono"><span className="dot" /> REC</div>
      <div className="vx-fill" />
      <div className="fx-hint mono">Listening...</div>
    </div>
  )
}

// Sounds for the two transitions, made in the browser. Returns a function that fades them out early.
export function playFxSound(kind) {
  try {
    const AC = window.AudioContext || window.webkitAudioContext
    if (!AC) return null
    const ctx = new AC()
    const t0 = ctx.currentTime
    const master = ctx.createGain()
    master.gain.value = 0.8
    master.connect(ctx.destination)

    const noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate)
    const nd = noise.getChannelData(0)
    for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1

    // a short burst of filtered noise (shutter clicks, paper swishes)
    const burst = (t, dur, type, freq, vol) => {
      const s = ctx.createBufferSource()
      s.buffer = noise
      const f = ctx.createBiquadFilter()
      f.type = type
      f.frequency.value = freq
      const g = ctx.createGain()
      g.gain.setValueAtTime(vol, t0 + t)
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + t + dur)
      s.connect(f).connect(g).connect(master)
      s.start(t0 + t)
      s.stop(t0 + t + dur + 0.05)
    }

    const tone = (t, freq, dur, vol) => {
      const o = ctx.createOscillator()
      o.type = 'sine'
      o.frequency.value = freq
      const g = ctx.createGain()
      g.gain.setValueAtTime(0.0001, t0 + t)
      g.gain.exponentialRampToValueAtTime(vol, t0 + t + 0.02)
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + t + dur)
      o.connect(g).connect(master)
      o.start(t0 + t)
      o.stop(t0 + t + dur + 0.05)
    }

    if (kind === 'photo') {
      const shutter = (t) => {
        burst(t, 0.05, 'highpass', 1800, 0.7)
        burst(t + 0.09, 0.07, 'bandpass', 700, 0.6)
      }
      tone(0.5, 1800, 0.09, 0.12)
      tone(0.66, 1800, 0.09, 0.12)
      shutter(1.0)
      ;[1.15, 1.4, 1.65, 1.9, 2.15].forEach((t) => burst(t, 0.22, 'bandpass', 2400, 0.12))
      shutter(2.95)
    } else {
      tone(0.25, 880, 0.14, 0.14)
      // a soft pad that swells while "recording"
      ;[220, 330].forEach((f) => {
        const o = ctx.createOscillator()
        o.type = 'sine'
        o.frequency.value = f
        const g = ctx.createGain()
        g.gain.setValueAtTime(0.0001, t0 + 0.2)
        g.gain.exponentialRampToValueAtTime(0.09, t0 + 2.7)
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + 3.6)
        o.connect(g).connect(master)
        o.start(t0 + 0.2)
        o.stop(t0 + 3.7)
      })
      ;[0.7, 1.45, 2.2].forEach((t) => tone(t, 70, 0.2, 0.28)) // a heartbeat
      ;[784, 988, 1319].forEach((f, i) => tone(2.75 + i * 0.07, f, 0.9, 0.1)) // the chime as it floods
    }

    setTimeout(() => ctx.close().catch(() => {}), 5000)

    return () => {
      try {
        const now = ctx.currentTime
        master.gain.cancelScheduledValues(now)
        master.gain.setValueAtTime(Math.max(master.gain.value, 0.0001), now)
        master.gain.exponentialRampToValueAtTime(0.0001, now + 0.5)
        setTimeout(() => ctx.close().catch(() => {}), 800)
      } catch (e) {
        /* ignore */
      }
    }
  } catch (e) {
    return null
  }
}