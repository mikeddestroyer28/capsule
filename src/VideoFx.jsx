import { useEffect, useState } from 'react'
import './transitions.css'
import './videofx.css'

// How long the video transition lasts, in seconds
export const VIDEO_FX_SECONDS = 4.2

const FRAMES = ['/card-memories.jpg', '/card-clock.jpg', '/card-sand.jpg', '/hero-sky.jpg']

// a strip of film with the frames repeated three times, so it can loop without a gap
function Strip({ pos, reverse }) {
  const list = [...FRAMES, ...FRAMES, ...FRAMES]
  return (
    <div className={'cn-strip ' + pos + (reverse ? ' rev' : '')}>
      <div className="cn-reel">
        {list.map((src, i) => (
          <span key={i} className="cn-frame" style={{ backgroundImage: 'url(' + src + ')' }} />
        ))}
      </div>
    </div>
  )
}

// a running timecode, like a camera: hours:minutes:seconds:frames
function Timecode() {
  const [tc, setTc] = useState('00:00:00:00')
  useEffect(() => {
    const t0 = performance.now()
    const iv = setInterval(() => {
      const s = Math.max(0, (performance.now() - t0 - 2000) / 1000)
      const sec = Math.floor(s)
      const fr = Math.floor((s - sec) * 24)
      setTc('00:00:' + String(sec).padStart(2, '0') + ':' + String(fr).padStart(2, '0'))
    }, 42)
    return () => clearInterval(iv)
  }, [])
  return <span>{tc}</span>
}

// the video transition: TV switches on, countdown leader, film rolls, clapperboard, flash
export function VideoFx() {
  return (
    <div className="fx fx-video">
      <div className="cn-grain" />

      <div className="cn-leader">
        <div className="cn-circle">
          <span className="cn-sweep" />
          <span className="cn-cross h" />
          <span className="cn-cross v" />
          <span className="cn-num n3">3</span>
          <span className="cn-num n2">2</span>
          <span className="cn-num n1">1</span>
        </div>
      </div>

      <div className="cn-rolling">
        <Strip pos="top" />
        <Strip pos="bot" reverse />
        <div className="cn-vf">
          <span className="c tl" />
          <span className="c tr" />
          <span className="c bl" />
          <span className="c br" />
          <div className="cn-hud top mono">
            <span className="cn-rec"><i />REC</span>
            <Timecode />
          </div>
          <div className="cn-hud bot mono">
            <span>24 FPS</span>
            <span>1080P</span>
          </div>
        </div>
        <div className="cn-action">ACTION</div>
      </div>

      <div className="cn-clap">
        <div className="cn-stick" />
        <div className="cn-bar" />
        <div className="cn-board mono">
          <div><span>SCENE</span><b>01</b></div>
          <div><span>TAKE</span><b>01</b></div>
          <div><span>ROLL</span><b>CAPSULE</b></div>
        </div>
      </div>

      <div className="cn-on" />
      <div className="cn-flash" />
      <div className="cn-end" />
      <div className="fx-hint mono">Rolling...</div>
    </div>
  )
}

// The sound: projector flutter, countdown beeps, the clap. Returns a function that fades it out early.
export function playVideoFxSound() {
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
      g.gain.exponentialRampToValueAtTime(vol, t0 + t + 0.01)
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + t + dur)
      o.connect(g).connect(master)
      o.start(t0 + t)
      o.stop(t0 + t + dur + 0.05)
    }

    // projector: a soft flutter of noise, 24 times a second
    const src = ctx.createBufferSource()
    src.buffer = noise
    src.loop = true
    const bp = ctx.createBiquadFilter()
    bp.type = 'bandpass'
    bp.frequency.value = 520
    bp.Q.value = 0.8
    const flutter = ctx.createGain()
    flutter.gain.value = 0.06
    const lfo = ctx.createOscillator()
    lfo.frequency.value = 24
    const depth = ctx.createGain()
    depth.gain.value = 0.05
    lfo.connect(depth).connect(flutter.gain)
    const env = ctx.createGain()
    env.gain.setValueAtTime(0.0001, t0 + 0.4)
    env.gain.exponentialRampToValueAtTime(1, t0 + 0.9)
    env.gain.setValueAtTime(1, t0 + 3.0)
    env.gain.exponentialRampToValueAtTime(0.0001, t0 + 3.25)
    src.connect(bp).connect(flutter).connect(env).connect(master)
    src.start(t0 + 0.4)
    src.stop(t0 + 3.4)
    lfo.start(t0 + 0.4)
    lfo.stop(t0 + 3.4)

    tone(0.05, 2200, 0.4, 0.04) // the TV switching on
    ;[0.55, 1.0, 1.45].forEach((t) => tone(t, 1000, 0.12, 0.14)) // 3, 2, 1
    tone(1.95, 1000, 0.25, 0.16) // the last pop

    // the clap
    burst(3.27, 0.09, 'highpass', 1500, 0.9)
    tone(3.27, 110, 0.25, 0.3)

    setTimeout(() => ctx.close().catch(() => {}), 5500)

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