import { useEffect, useRef, useState } from 'react'
import { supabase } from './supabase'
import JavasOrb from './JavasOrb'
import MusicPlayer from './MusicPlayer'
import Showcase from './Showcase'
import { PhotoFx, VoiceFx, playFxSound, FX_SECONDS } from './Transitions'
import { VideoFx, playVideoFxSound, VIDEO_FX_SECONDS } from './VideoFx'
import { MemoryPicker, uploadMemories, CapsuleOpened, memoryLine, countsLine } from './MediaTools'
import './App.css'
import './javas.css'
import './extras.css'
import './verify.css'
import './media.css'
import './showcase.css'
import './responsive.css'

// Length of the warp video in seconds (the built-in sound is made to match)
const WARP_SECONDS = 8

// Longest prediction Javas will look at (the server enforces this too)
const JAVAS_MAX = 300

const PRESETS = [
  { label: '1 week', n: 1, unit: 'weeks' },
  { label: '1 month', n: 1, unit: 'months' },
  { label: '3 months', n: 3, unit: 'months' },
  { label: '6 months', n: 6, unit: 'months' },
  { label: '1 year', n: 1, unit: 'years' },
  { label: '5 years', n: 5, unit: 'years' },
  { label: '10 years', n: 10, unit: 'years' },
]

const UNITS = ['days', 'weeks', 'months', 'years']
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

// The words for each kind of capsule's "message" step
const KIND_COPY = {
  video: {
    kicker: '03 / 05 · Video',
    title: (
      <>Record your <em>video</em>.</>
    ),
    sub: 'Say it to your future self, or show them something. Up to 90 seconds. It stays sealed until the day it returns.',
    need: 'video',
    missing: 'Add a video to continue.',
  },
  photo: {
    kicker: '03 / 05 · Photos',
    title: (
      <>Choose your <em>photos</em>.</>
    ),
    sub: 'Up to 6 photos. They stay sealed until the day your capsule returns.',
    need: 'photo',
    missing: 'Add at least one photo to continue.',
  },
  voice: {
    kicker: '03 / 05 · Voice',
    title: (
      <>Record a <em>voice note</em>.</>
    ),
    sub: 'Speak to the future. Up to 3 minutes each. It stays sealed until the day it returns.',
    need: 'audio',
    missing: 'Record a voice note to continue.',
  },
}

// What the address bar said when the site opened (links from emails carry ?verify= or ?capsule=)
const initialParams = (() => {
  try {
    const p = new URLSearchParams(window.location.search)
    return { verify: p.get('verify') || '', capsule: p.get('capsule') || '', legacy: p.has('confirm') }
  } catch (e) {
    return { verify: '', capsule: '', legacy: false }
  }
})()

// small helpers for what this browser remembers
function lsGet(k) {
  try {
    return localStorage.getItem(k) || ''
  } catch (e) {
    return ''
  }
}
function lsSet(k, v) {
  try {
    if (v) localStorage.setItem(k, v)
    else localStorage.removeItem(k)
  } catch (e) {
    /* ignore */
  }
}
function lsJson(k) {
  try {
    return JSON.parse(localStorage.getItem(k) || 'null')
  } catch (e) {
    return null
  }
}

function addTime(date, n, unit) {
  const d = new Date(date)
  if (unit === 'days') d.setDate(d.getDate() + n)
  else if (unit === 'weeks') d.setDate(d.getDate() + n * 7)
  else if (unit === 'months') d.setMonth(d.getMonth() + n)
  else d.setFullYear(d.getFullYear() + n)
  d.setHours(8, 0, 0, 0)
  return d
}

function computeReveal(mode, amount, unit, customDate) {
  if (mode === 'date') {
    if (!customDate) return null
    return new Date(customDate + 'T08:00:00')
  }
  const n = Math.floor(Number(amount))
  if (!n || n < 1) return null
  return addTime(new Date(), n, unit)
}

function tomorrowString() {
  const d = new Date()
  d.setDate(d.getDate() + 1)
  return d.toISOString().split('T')[0]
}

function formatLong(d) {
  return d.toLocaleDateString(undefined, {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  })
}

function formatShort(iso) {
  return new Date(iso + 'T08:00:00').toLocaleDateString(undefined, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  })
}

// Tell Javas (the orb) that something happened on the site
function emit(type, data) {
  try {
    window.dispatchEvent(new CustomEvent('javas:event', { detail: { type, ...(data || {}) } }))
  } catch (e) {
    /* ignore */
  }
}

// Make the orb show a feeling for a moment (laugh, impressed, doubtful, curious, warm)
function orbMood(mood) {
  if (!mood || mood === 'neutral') return
  setTimeout(() => {
    const el = document.querySelector('.javas-presence')
    if (!el) return
    el.classList.add('mood-' + mood)
    setTimeout(() => el.classList.remove('mood-' + mood), 2000)
  }, 120)
}

// Ask Javas to say a specific live line (his chat replies) and show how he feels about it
function javasSay(text, opts) {
  try {
    window.dispatchEvent(new CustomEvent('javas:say', { detail: { text, ...(opts || {}) } }))
  } catch (e) {
    /* ignore */
  }
  if (opts && opts.mood) orbMood(opts.mood)
}

function isQuiet() {
  try {
    return localStorage.getItem('javasMode') === 'quiet'
  } catch (e) {
    return false
  }
}

// Talk to the Javas function on Supabase
async function callJavas(body) {
  try {
    const { data, error } = await supabase.functions.invoke('javas', {
      body: { voice: false, ...body },
    })
    if (error) {
      let msg = 'Javas is unavailable right now. Please try again in a moment.'
      try {
        const j = await error.context.json()
        if (j && j.error) msg = j.error
      } catch (e) {
        /* keep the default message */
      }
      return { error: msg }
    }
    return { data }
  } catch (e) {
    return { error: 'Javas is unavailable right now. Please try again in a moment.' }
  }
}

/* ---------- Live starfield (twinkling stars, scroll drift, shooting stars) ---------- */
function Starfield() {
  const ref = useRef(null)

  useEffect(() => {
    const canvas = ref.current
    const ctx = canvas.getContext('2d')
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    let w = 0
    let h = 0
    let stars = []
    let shots = []
    let raf = 0
    let scrollY = window.scrollY
    let lastT = 0
    let nextShot = 2500

    function resize() {
      w = window.innerWidth
      h = window.innerHeight
      canvas.width = w * dpr
      canvas.height = h * dpr
      canvas.style.width = w + 'px'
      canvas.style.height = h + 'px'
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      const count = Math.floor((w * h) / 5200)
      stars = Array.from({ length: count }, () => {
        const roll = Math.random()
        return {
          x: Math.random() * w,
          y: Math.random() * h,
          r: Math.random() * 1.15 + 0.25,
          a: Math.random() * 0.55 + 0.25,
          tw: Math.random() * 2 + 0.4,
          ph: Math.random() * Math.PI * 2,
          z: Math.random() * 0.8 + 0.2,
          c: roll < 0.12 ? '#ffe2b8' : roll < 0.3 ? '#b7c8ff' : '#ffffff',
        }
      })
    }

    function onScroll() {
      scrollY = window.scrollY
    }

    function frame(t) {
      const dt = Math.min(0.05, (t - lastT) / 1000 || 0)
      lastT = t
      ctx.clearRect(0, 0, w, h)

      for (const s of stars) {
        const tw = reduce ? 1 : 0.5 + 0.5 * Math.sin((t / 1000) * s.tw + s.ph)
        let y = (s.y - scrollY * 0.06 * s.z) % h
        if (y < 0) y += h
        ctx.globalAlpha = s.a * (0.35 + 0.65 * tw)
        ctx.fillStyle = s.c
        ctx.beginPath()
        ctx.arc(s.x, y, s.r, 0, Math.PI * 2)
        ctx.fill()
      }

      if (!reduce) {
        nextShot -= dt * 1000
        if (nextShot <= 0) {
          const ang = ((20 + Math.random() * 20) * Math.PI) / 180
          const speed = 700 + Math.random() * 500
          shots.push({
            x: Math.random() * w * 0.7,
            y: Math.random() * h * 0.45,
            vx: Math.cos(ang) * speed,
            vy: Math.sin(ang) * speed,
            life: 1,
          })
          nextShot = 5000 + Math.random() * 6000
        }
        shots = shots.filter((s) => s.life > 0 && s.x < w + 100 && s.y < h + 100)
        for (const s of shots) {
          s.x += s.vx * dt
          s.y += s.vy * dt
          s.life -= dt * 0.9
          const tx = s.x - s.vx * 0.12
          const ty = s.y - s.vy * 0.12
          const g = ctx.createLinearGradient(s.x, s.y, tx, ty)
          g.addColorStop(0, 'rgba(255,255,255,1)')
          g.addColorStop(1, 'rgba(255,255,255,0)')
          ctx.globalAlpha = Math.max(s.life, 0)
          ctx.strokeStyle = g
          ctx.lineWidth = 1.6
          ctx.beginPath()
          ctx.moveTo(s.x, s.y)
          ctx.lineTo(tx, ty)
          ctx.stroke()
        }
      }

      ctx.globalAlpha = 1
      if (!reduce) raf = requestAnimationFrame(frame)
    }

    resize()
    window.addEventListener('resize', resize)
    window.addEventListener('scroll', onScroll, { passive: true })
    raf = requestAnimationFrame(frame)

    return () => {
      cancelAnimationFrame(raf)
      window.removeEventListener('resize', resize)
      window.removeEventListener('scroll', onScroll)
    }
  }, [])

  return <canvas className="stars" ref={ref} aria-hidden="true" />
}

/* ---------- Loading screen ---------- */
function Loader({ progress, out }) {
  return (
    <div className={out ? 'loader out' : 'loader'}>
      <div className="loader-orbit" />
      <div className="loader-logo">capsule<span>.</span></div>
      <div className="loader-bar"><i style={{ width: progress + '%' }} /></div>
      <div className="loader-text mono">Preparing your capsule</div>
    </div>
  )
}

/* ---------- Constellation progress ---------- */
function Constellation({ step }) {
  const pts = [[8, 26], [62, 10], [116, 28], [170, 8], [212, 22]]
  return (
    <svg className="constellation" viewBox="0 0 220 40" aria-hidden="true">
      {pts.slice(0, -1).map((p, i) => (
        <line
          key={'l' + i}
          x1={p[0]}
          y1={p[1]}
          x2={pts[i + 1][0]}
          y2={pts[i + 1][1]}
          className={i < step ? 'cl on' : 'cl'}
        />
      ))}
      {pts.map((p, i) => (
        <circle
          key={'c' + i}
          cx={p[0]}
          cy={p[1]}
          r={i === step ? 4.5 : 3}
          className={i < step ? 'cs done' : i === step ? 'cs now' : 'cs'}
        />
      ))}
    </svg>
  )
}

/* ---------- The capsule page: "locked in" before the date, opened on and after it ---------- */
function ConfirmScreen({ result, token, onHome }) {
  const s = result.status
  const target = result.revealAt ? new Date(result.revealAt).getTime() : 0
  const [clock, setClock] = useState(() => Date.now())
  const [shown, setShown] = useState(0)
  const past = target > 0 && target <= Date.now()
  const totalDays = target && !past ? Math.max(0, Math.ceil((target - Date.now()) / 86400000)) : 0
  const teaser = countsLine(result.photos || 0, result.videos || 0, result.voices || 0)

  useEffect(() => {
    const t = setInterval(() => setClock(Date.now()), 1000)
    return () => clearInterval(t)
  }, [])

  // the number of days counts up from zero
  useEffect(() => {
    if (s !== 'ok') return undefined
    let raf = 0
    let start = 0
    const tick = (t) => {
      if (!start) start = t
      const p = Math.min(1, (t - start) / 1800)
      setShown(Math.round(totalDays * (1 - Math.pow(1 - p, 3))))
      if (p < 1) raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [s, totalDays])

  const left = Math.max(0, target - clock)
  const d = Math.floor(left / 86400000)
  const h = Math.floor((left % 86400000) / 3600000)
  const m = Math.floor((left % 3600000) / 60000)
  const sec = Math.floor((left % 60000) / 1000)
  const pad = (n) => String(n).padStart(2, '0')

  if (s === 'ok') {
    return (
      <div className="stage" key="capsule">
        <div className="step-kicker mono">Your capsule</div>
        <div className="cf-wrap">
          <div className="cf-seal">
            <svg viewBox="0 0 120 120" aria-hidden="true">
              <defs>
                <linearGradient id="cfgrad" x1="0" y1="0" x2="1" y2="1">
                  <stop offset="0" stopColor="#8f7cff" />
                  <stop offset="1" stopColor="#5de6d2" />
                </linearGradient>
              </defs>
              <circle className="cf-ring-bg" cx="60" cy="60" r="54" />
              <circle className="cf-ring" cx="60" cy="60" r="54" />
            </svg>
            <span className="cf-pulse" />
            <span className="cf-pulse p2" />
            <div className="cf-core">✦</div>
          </div>

          <div>
            {past ? (
              <>
                <h2 className="q" style={{ marginBottom: 6 }}>
                  Your capsule has <em>returned</em>{result.name ? ', ' + result.name : ''}.
                </h2>
                <div className="cf-date">{formatLong(new Date(target))}</div>
              </>
            ) : (
              <>
                <h2 className="q" style={{ marginBottom: 6 }}>
                  Capsule <em>locked in</em>{result.name ? ', ' + result.name : ''}.
                </h2>
                <div className="cf-days">{shown.toLocaleString()}</div>
                <div className="cf-unit mono">days until it returns</div>
                {target > 0 && <div className="cf-date">{formatLong(new Date(target))}</div>}
                {target > 0 && (
                  <div className="cf-readout mono">
                    T-minus <b>{d.toLocaleString()}</b> : <b>{pad(h)}</b> : <b>{pad(m)}</b> : <b>{pad(sec)}</b>
                  </div>
                )}
              </>
            )}
          </div>
        </div>

        {past && token && <CapsuleOpened token={token} />}

        {!past && teaser && <p className="teaser mono">Sealed inside: {teaser}</p>}

        {!past && (
          <p className="cf-foot">
            On the day, it comes back to your inbox, and this page opens with everything you
            sealed. There is nothing more to do. Forget about it. That is rather the point.
          </p>
        )}
        <div className="nav-row">
          <button type="button" className="btn-star" onClick={onHome}>
            Seal another capsule
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className="stage" key="capsule-other">
      <div className="step-kicker mono">Your capsule</div>
      {(s === 'idle' || s === 'working') && (
        <>
          <h2 className="q">Opening your <em>capsule</em>.</h2>
          <p className="q-sub">One moment.</p>
        </>
      )}
      {s === 'invalid' && (
        <>
          <h2 className="q">That link <em>does not work</em>.</h2>
          <p className="q-sub">It may be old or mistyped.</p>
        </>
      )}
      {s === 'error' && (
        <>
          <h2 className="q">We could not <em>open it</em> just now.</h2>
          <p className="q-sub">Please try the link again in a moment.</p>
        </>
      )}
      <div className="nav-row">
        <button type="button" className="btn-star" onClick={onHome}>
          Go to capsule
        </button>
      </div>
    </div>
  )
}

/* ---------- The page people land on after clicking "Confirm my email" ---------- */
function VerifiedScreen({ state, canContinue, onContinue }) {
  const s = state.status
  if (s === 'ok' || s === 'already') {
    return (
      <div className="stage" key="verified">
        <div className="step-kicker mono">Email verified</div>
        <div className="cf-wrap">
          <div className="cf-seal">
            <svg viewBox="0 0 120 120" aria-hidden="true">
              <defs>
                <linearGradient id="vfgrad" x1="0" y1="0" x2="1" y2="1">
                  <stop offset="0" stopColor="#8f7cff" />
                  <stop offset="1" stopColor="#5de6d2" />
                </linearGradient>
              </defs>
              <circle className="cf-ring-bg" cx="60" cy="60" r="54" />
              <circle className="cf-ring" cx="60" cy="60" r="54" style={{ stroke: 'url(#vfgrad)' }} />
            </svg>
            <span className="cf-pulse" />
            <span className="cf-pulse p2" />
            <div className="cf-core">✦</div>
          </div>
          <div>
            <h2 className="q" style={{ marginBottom: 10 }}>
              Email <em>verified</em>.
            </h2>
            <p className="q-sub" style={{ marginBottom: 0 }}>
              {state.email ? state.email + ' is confirmed. ' : ''}
              {canContinue
                ? 'You can carry on sealing your capsule right here. If the other tab is still open, it continues by itself too.'
                : 'You can go back to the page where you were sealing your capsule. It continues by itself.'}
            </p>
          </div>
        </div>
        <div className="nav-row">
          <button type="button" className="btn-star" onClick={onContinue}>
            {canContinue ? 'Continue sealing' : 'Go to capsule'}
          </button>
        </div>
      </div>
    )
  }
  return (
    <div className="stage" key="verified-other">
      <div className="step-kicker mono">Email verification</div>
      {(s === 'idle' || s === 'working') && (
        <>
          <h2 className="q">Checking your <em>link</em>.</h2>
          <p className="q-sub">One moment.</p>
        </>
      )}
      {s === 'invalid' && (
        <>
          <h2 className="q">That link <em>does not work</em>.</h2>
          <p className="q-sub">
            It may be old or mistyped. Start sealing a capsule again and we will send you a fresh
            link.
          </p>
        </>
      )}
      {s === 'error' && (
        <>
          <h2 className="q">We could not <em>check</em> just now.</h2>
          <p className="q-sub">Please open the link from your email again in a moment.</p>
        </>
      )}
      <div className="nav-row">
        <button type="button" className="btn-star" onClick={onContinue}>
          Go to capsule
        </button>
      </div>
    </div>
  )
}

/* ---------- Time warp sound ---------- */
// Built-in placeholder sound, made in the browser (no file needed).
function playSynthWarp(seconds) {
  try {
    const AC = window.AudioContext || window.webkitAudioContext
    if (!AC) return null
    const ctx = new AC()
    const t0 = ctx.currentTime
    const D = seconds

    const master = ctx.createGain()
    master.gain.setValueAtTime(0.0001, t0)
    master.gain.exponentialRampToValueAtTime(0.5, t0 + 0.8)
    master.gain.setValueAtTime(0.5, t0 + D)
    master.gain.exponentialRampToValueAtTime(0.0001, t0 + D + 1.2)
    master.connect(ctx.destination)

    const osc = ctx.createOscillator()
    osc.type = 'sawtooth'
    osc.frequency.setValueAtTime(50, t0)
    osc.frequency.exponentialRampToValueAtTime(700, t0 + D * 0.9)
    const lp = ctx.createBiquadFilter()
    lp.type = 'lowpass'
    lp.frequency.setValueAtTime(140, t0)
    lp.frequency.exponentialRampToValueAtTime(6000, t0 + D * 0.9)
    const g1 = ctx.createGain()
    g1.gain.value = 0.2
    osc.connect(lp).connect(g1).connect(master)

    const osc2 = ctx.createOscillator()
    osc2.type = 'sine'
    osc2.frequency.setValueAtTime(110, t0)
    osc2.frequency.exponentialRampToValueAtTime(1500, t0 + D * 0.9)
    const g2 = ctx.createGain()
    g2.gain.value = 0.09
    osc2.connect(g2).connect(master)

    const len = Math.floor(ctx.sampleRate * (D + 1))
    const buf = ctx.createBuffer(1, len, ctx.sampleRate)
    const data = buf.getChannelData(0)
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1
    const noise = ctx.createBufferSource()
    noise.buffer = buf
    const bp = ctx.createBiquadFilter()
    bp.type = 'bandpass'
    bp.Q.value = 1.0
    bp.frequency.setValueAtTime(180, t0)
    bp.frequency.exponentialRampToValueAtTime(5500, t0 + D * 0.9)
    const g3 = ctx.createGain()
    g3.gain.value = 0.5
    noise.connect(bp).connect(g3).connect(master)

    const boom = ctx.createOscillator()
    boom.type = 'sine'
    boom.frequency.setValueAtTime(110, t0 + D - 0.6)
    boom.frequency.exponentialRampToValueAtTime(45, t0 + D + 0.8)
    const g4 = ctx.createGain()
    g4.gain.setValueAtTime(0.0001, t0)
    g4.gain.setValueAtTime(0.0001, t0 + D - 0.6)
    g4.gain.exponentialRampToValueAtTime(0.3, t0 + D - 0.4)
    g4.gain.exponentialRampToValueAtTime(0.0001, t0 + D + 1)
    boom.connect(g4).connect(master)

    osc.start(t0)
    osc2.start(t0)
    noise.start(t0)
    boom.start(t0)
    osc.stop(t0 + D + 1.3)
    osc2.stop(t0 + D + 1.3)
    noise.stop(t0 + D + 1.3)
    boom.stop(t0 + D + 1.3)

    setTimeout(() => ctx.close().catch(() => {}), (D + 2) * 1000)

    return () => {
      try {
        const now = ctx.currentTime
        master.gain.cancelScheduledValues(now)
        master.gain.setValueAtTime(Math.max(master.gain.value, 0.0001), now)
        master.gain.exponentialRampToValueAtTime(0.0001, now + 0.6)
        setTimeout(() => ctx.close().catch(() => {}), 900)
      } catch (e) {
        /* ignore */
      }
    }
  } catch (e) {
    return null
  }
}

// Uses public/warp.mp3 if it exists, otherwise the built-in sound.
function playWarpSound(seconds, file) {
  if (file && file.ok && file.el) {
    const a = file.el
    try {
      a.currentTime = 0
    } catch (e) {
      /* ignore */
    }
    a.volume = 0.9
    a.play().catch(() => {})
    return () => {
      let v = a.volume
      const t = setInterval(() => {
        v -= 0.1
        if (v <= 0) {
          clearInterval(t)
          a.pause()
        } else {
          a.volume = v
        }
      }, 60)
    }
  }
  return playSynthWarp(seconds)
}

export default function App() {
  // loading
  const [ready, setReady] = useState(false)
  const [showLoader, setShowLoader] = useState(true)
  const [progress, setProgress] = useState(0)

  // pages: 'home' | 'seal' | 'verify' (from the email link) | 'capsule' (the locked-in page)
  const [view, setView] = useState(() =>
    initialParams.verify || initialParams.legacy ? 'verify' : initialParams.capsule ? 'capsule' : 'home'
  )
  const [warp, setWarp] = useState(null) // null | 'in' | 'out'
  const [warpKind, setWarpKind] = useState('warp') // 'warp' (video) | 'photo' | 'voice'
  const [origin, setOrigin] = useState({ x: 0, y: 0 })

  // seal flow. kind = 'prediction' (the original text capsule) | 'video' | 'photo' | 'voice'
  const [kind, setKind] = useState('prediction')
  const [step, setStep] = useState(0)
  const [name, setName] = useState(() => lsGet('capsuleName'))
  const [email, setEmail] = useState('')
  const [email2, setEmail2] = useState('')
  const [prediction, setPrediction] = useState('')
  const [mode, setMode] = useState('duration') // 'duration' | 'date'
  const [amount, setAmount] = useState('1')
  const [unit, setUnit] = useState('years')
  const [customDate, setCustomDate] = useState('')
  const [status, setStatus] = useState('idle')
  const [errorMsg, setErrorMsg] = useState('')
  const [sealedOn, setSealedOn] = useState('')
  const [sealedToken, setSealedToken] = useState('')
  const [scrolled, setScrolled] = useState(false)

  // photos, videos and voice notes added to the capsule, and how their upload went
  const [memories, setMemories] = useState([])
  const [uploadInfo, setUploadInfo] = useState({ busy: false, at: 0, total: 0, failed: [] })

  // email verification: who this browser has proven (identity) and a check in progress (pending)
  const [identity, setIdentity] = useState(() => {
    const v = lsJson('capsuleIdentity')
    return v && v.email && v.token ? v : null
  })
  const [pending, setPending] = useState(() => {
    const v = lsJson('capsulePending')
    return v && v.email && v.token ? v : null
  })
  const [changingEmail, setChangingEmail] = useState(false)
  const [emailCheck, setEmailCheck] = useState({ status: 'idle' }) // idle | sending | verified
  const [waitNow, setWaitNow] = useState(() => Date.now())

  // pages opened from emails
  const [verifyState, setVerifyState] = useState({ status: 'idle', email: '' })
  const [capsuleToken, setCapsuleToken] = useState(initialParams.capsule)
  const [capsule, setCapsule] = useState({ status: 'idle' }) // idle | working | ok | invalid | error

  // Javas: sharpen, conversation, and reacting on his own
  const [javas, setJavas] = useState({ status: 'idle', data: null, msg: '' }) // idle | loading | done | error
  const [javasDate, setJavasDate] = useState('')
  const [chat, setChat] = useState({ open: false, busy: false, turns: [], done: false, error: '' })
  const [chatInput, setChatInput] = useState('')
  const [listen, setListen] = useState(() => lsGet('javasListen') === 'on')

  const heroRef = useRef(null)
  const bgRef = useRef(null)
  const email2Ref = useRef(null)
  const verifyStarted = useRef(false)
  const capsuleFetched = useRef('')
  const lastReacted = useRef('')
  const reactCount = useRef(0)
  const warpDone = useRef(false)
  const stopSound = useRef(null)
  const safetyTimer = useRef(null)
  const warpUrl = useRef(null)
  const warpFile = useRef({ el: null, ok: false })

  // the latest values, for code that runs later (timers and messages from other tabs)
  const live = useRef({})
  live.current = { view, step, pending, identity, name }

  // What step 2 of the flow should show:
  //  returning = this browser already proved an email and is not switching
  //  waiting   = a check is really in progress (or just finished)
  const returning = !!identity && !changingEmail
  const waiting = emailCheck.status === 'verified' || (!!pending && !returning)

  // Where the seal flow starts: people we already know skip straight to the message step
  function firstStep() {
    const l = live.current
    return l.identity && l.name && l.name.trim() ? 2 : 0
  }

  // forget the photos, videos and voice notes picked so far
  function clearMemories() {
    memories.forEach((m) => {
      try {
        URL.revokeObjectURL(m.url)
      } catch (e) {
        /* ignore */
      }
    })
    setMemories([])
  }

  // The email is confirmed: remember it, show a short celebration, then go on to the message step
  function finishVerified(id) {
    lsSet('capsuleIdentity', JSON.stringify(id))
    lsSet('capsulePending', '')
    setIdentity(id)
    setPending(null)
    setChangingEmail(false)
    setEmail('')
    setEmail2('')
    setEmailCheck({ status: 'verified' })
    emit('verified')
    orbMood('impressed')
    setTimeout(() => {
      setEmailCheck({ status: 'idle' })
      setStep(2)
    }, 1700)
  }

  // Preload everything before showing the site
  useEffect(() => {
    let cancelled = false
    const started = Date.now()

    const images = ['/hero-sky.jpg', '/card-memories.jpg', '/card-clock.jpg', '/card-sand.jpg']
    const fonts = [
      '300 1em Sora',
      '600 1em Sora',
      '400 1em Manrope',
      '700 1em Manrope',
      '400 1em "Space Mono"',
    ]
    const total = images.length + fonts.length
    let done = 0
    const bump = () => {
      done += 1
      if (!cancelled) setProgress(Math.round((done / total) * 100))
    }

    const jobs = [
      ...images.map(
        (src) =>
          new Promise((resolve) => {
            const img = new Image()
            img.onload = img.onerror = () => {
              bump()
              resolve()
            }
            img.src = src
          })
      ),
      ...fonts.map((f) =>
        (document.fonts ? document.fonts.load(f) : Promise.resolve())
          .catch(() => {})
          .then(bump)
      ),
    ]

    Promise.all(jobs).then(() => {
      const wait = Math.max(0, 1000 - (Date.now() - started))
      setTimeout(() => {
        if (!cancelled) setReady(true)
      }, wait)
    })

    // never block the site for more than 8 seconds
    const safety = setTimeout(() => {
      if (!cancelled) setReady(true)
    }, 8000)

    // warm up the warp video and sound in the background
    fetch('/warp.mp4')
      .then((r) => r.blob())
      .then((b) => {
        if (!cancelled) warpUrl.current = URL.createObjectURL(b)
      })
      .catch(() => {})

    try {
      const el = new Audio()
      el.preload = 'auto'
      el.addEventListener('canplay', () => {
        warpFile.current.ok = true
      })
      el.addEventListener('error', () => {
        warpFile.current.ok = false
      })
      el.src = '/warp.mp3'
      warpFile.current.el = el
    } catch (e) {
      /* ignore */
    }

    return () => {
      cancelled = true
      clearTimeout(safety)
    }
  }, [])

  // remove the loader after it has faded out
  useEffect(() => {
    if (!ready) return undefined
    const t = setTimeout(() => setShowLoader(false), 900)
    return () => clearTimeout(t)
  }, [ready])

  // remember the name, so it is already there next time (and on the other tab)
  useEffect(() => {
    lsSet('capsuleName', name.trim())
  }, [name])

  // Javas: react when a photo, video or voice note is added to the capsule
  const memCount = useRef(0)
  useEffect(() => {
    if (memories.length > memCount.current) {
      const last = memories[memories.length - 1]
      if (last) emit('memory', { kind: last.kind })
    }
    memCount.current = memories.length
  }, [memories])

  // Javas: tell him when the home page is showing
  useEffect(() => {
    if (ready && view === 'home') emit('home')
  }, [ready, view])

  // Make sure the email this browser remembers is still valid on the server
  useEffect(() => {
    if (!ready || !identity) return
    supabase.rpc('email_check_status', { p_device_token: identity.token }).then(({ data }) => {
      if (data && data.status !== 'verified') {
        lsSet('capsuleIdentity', '')
        setIdentity(null)
      }
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready])

  // A check for the address we already know is pointless: forget it
  useEffect(() => {
    if (identity && pending && pending.email === identity.email) {
      lsSet('capsulePending', '')
      setPending(null)
    }
  }, [identity, pending])

  // When another tab of this browser verifies the email, this tab hears about it straight away
  useEffect(() => {
    function onStorage(e) {
      if (e.key !== 'capsuleIdentity' || !e.newValue) return
      let id = null
      try {
        id = JSON.parse(e.newValue)
      } catch (err) {
        return
      }
      if (!id || !id.email || !id.token) return
      const l = live.current
      if (l.view === 'seal' && l.step === 1 && l.pending && l.pending.email === id.email) {
        finishVerified(id)
      } else {
        setIdentity(id)
        setPending((p) => (p && p.email === id.email ? null : p))
      }
    }
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // The page opened from "Confirm my email": runs once
  useEffect(() => {
    if (!ready || view !== 'verify' || verifyStarted.current) return
    verifyStarted.current = true
    emit('warp:start') // keeps Javas quiet until we have a result
    const token = initialParams.verify
    if (!UUID.test(token)) {
      setVerifyState({ status: 'invalid', email: '' })
      return
    }
    setVerifyState({ status: 'working', email: '' })
    supabase.rpc('confirm_email', { p_token: token }).then(({ data, error }) => {
      if (error || !data) {
        setVerifyState({ status: 'error', email: '' })
        return
      }
      if (data.status === 'ok' || data.status === 'already') {
        setVerifyState({ status: data.status, email: data.email || '' })
        emit('warp:end')
        if (data.status === 'ok') {
          emit('verified')
          orbMood('impressed')
        }

        // whoever holds the link owns the address, so this browser is now verified too
        if (data.email && UUID.test(data.device_token || '')) {
          const id = { email: data.email, token: data.device_token }
          lsSet('capsuleIdentity', JSON.stringify(id))
          const pend = lsJson('capsulePending')
          if (pend && pend.email === data.email) lsSet('capsulePending', '')
          setIdentity(id)
          setPending((p) => (p && p.email === data.email ? null : p))
        }
      } else {
        setVerifyState({ status: 'invalid', email: '' })
      }
    })
  }, [ready, view])

  // The capsule page: loads the capsule's details and what is sealed inside (counts only)
  useEffect(() => {
    if (!ready || view !== 'capsule' || !capsuleToken || capsuleFetched.current === capsuleToken) return
    capsuleFetched.current = capsuleToken
    emit('warp:start')
    if (!UUID.test(capsuleToken)) {
      setCapsule({ status: 'invalid' })
      return
    }
    setCapsule({ status: 'working' })
    supabase.rpc('capsule_info', { p_token: capsuleToken }).then(({ data, error }) => {
      if (error || !data) {
        setCapsule({ status: 'error' })
        return
      }
      if (data.status !== 'ok') {
        setCapsule({ status: 'invalid' })
        return
      }
      setCapsule({
        status: 'ok',
        name: data.name || '',
        revealAt: data.reveal_at || '',
        photos: data.photos || 0,
        videos: data.videos || 0,
        voices: data.voices || 0,
      })
      emit('warp:end')
      if (!data.returned) {
        emit('locked_in')
        orbMood('impressed')
      }
    })
  }, [ready, view, capsuleToken])

  // While we wait for the email link to be clicked, ask the server every 3 seconds
  useEffect(() => {
    if (view !== 'seal' || step !== 1 || !waiting || !pending || emailCheck.status === 'verified') {
      return undefined
    }
    let stop = false
    const tick = async () => {
      setWaitNow(Date.now())
      const { data } = await supabase.rpc('email_check_status', { p_device_token: pending.token })
      if (stop || !data) return
      if (data.status === 'verified') {
        finishVerified({ email: data.email || pending.email, token: pending.token })
      } else if (data.status === 'unknown') {
        lsSet('capsulePending', '')
        setPending(null)
      }
    }
    const iv = setInterval(tick, 3000)
    return () => {
      stop = true
      clearInterval(iv)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, step, waiting, pending, emailCheck.status])

  // Javas: tell him which step of the seal flow is showing
  // (video, photo and voice capsules use step number 99 on the message step, so he stays quiet there)
  useEffect(() => {
    if (view === 'seal' && status !== 'done') {
      emit('step', { step: step === 2 && kind !== 'prediction' ? '2_' + kind : step, name: name.trim() })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, step, status, kind])

  // Javas reacts on his own (only if the visitor switched it on): after a pause in typing
  useEffect(() => {
    if (!listen || view !== 'seal' || step !== 2 || kind !== 'prediction' || chat.open || isQuiet()) {
      return undefined
    }
    const text = prediction.trim()
    if (
      text.length < 25 ||
      text.length > JAVAS_MAX ||
      text === lastReacted.current ||
      reactCount.current >= 2
    ) {
      return undefined
    }
    const t = setTimeout(async () => {
      lastReacted.current = text
      reactCount.current += 1
      const r = await callJavas({ mode: 'react', prediction: text })
      if (r.data && r.data.reply) {
        javasSay(r.data.reply, { priority: 'high', id: 'react', mood: r.data.mood })
      }
    }, 5500)
    return () => clearTimeout(t)
  }, [prediction, listen, view, step, kind, chat.open])

  // Scroll: nav style + hero parallax
  useEffect(() => {
    function onScroll() {
      const y = window.scrollY
      setScrolled(y > 40)
      if (bgRef.current && y < 1200) {
        bgRef.current.style.transform = 'translateY(' + y * 0.18 + 'px)'
      }
    }
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  // Lock page scroll while loading and during the warp
  useEffect(() => {
    document.body.style.overflow = warp || !ready ? 'hidden' : ''
  }, [warp, ready])

  // Soft glow that follows the mouse in the hero
  function onHeroMove(e) {
    if (!heroRef.current) return
    const r = heroRef.current.getBoundingClientRect()
    heroRef.current.style.setProperty('--mx', e.clientX - r.left + 'px')
    heroRef.current.style.setProperty('--my', e.clientY - r.top + 'px')
  }

  // ----- Transition into the seal flow (k = which kind of capsule the visitor chose) -----
  // text predictions and videos use the time warp; photos and voice notes have their own
  function startWarp(e, k) {
    if (e && e.preventDefault) e.preventDefault()
    if (warp) return

    const nextKind = k || 'prediction'
    if (nextKind !== kind) clearMemories()
    setKind(nextKind)
    const fx = nextKind === 'photo' || nextKind === 'voice' || nextKind === 'video' ? nextKind : 'warp'
    setWarpKind(fx)

    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setStatus('idle')
      setErrorMsg('')
      setStep(firstStep())
      setView('seal')
      window.scrollTo(0, 0)
      return
    }

    const x = (e && e.clientX) || window.innerWidth / 2
    const y = (e && e.clientY) || window.innerHeight / 2
    setOrigin({ x, y })
    warpDone.current = false
    setWarp('in')
    emit('warp:start')

    if (fx === 'warp') {
      stopSound.current = playWarpSound(WARP_SECONDS, warpFile.current)
      // safety net in case the video cannot play
      safetyTimer.current = setTimeout(() => finishWarp(true), (WARP_SECONDS + 3) * 1000)
    } else {
      stopSound.current = fx === 'video' ? playVideoFxSound() : playFxSound(fx)
      safetyTimer.current = setTimeout(() => finishWarp(false), (fx === 'video' ? VIDEO_FX_SECONDS : FX_SECONDS[fx]) * 1000)
    }
  }

  function finishWarp(skipped) {
    if (warpDone.current) return
    warpDone.current = true
    clearTimeout(safetyTimer.current)

    const stop = stopSound.current
    stopSound.current = null
    if (stop) {
      if (skipped) stop()
      else setTimeout(stop, 1200)
    }

    // people we already know go straight to the message step
    setStatus('idle')
    setErrorMsg('')
    setStep(firstStep())
    setView('seal')
    window.scrollTo(0, 0)
    setWarp('out')
    emit('warp:end')
    setTimeout(() => setWarp(null), 1100)
  }

  function clearAddressBar() {
    try {
      if (window.location.search) window.history.replaceState({}, '', window.location.pathname)
    } catch (err) {
      /* ignore */
    }
  }

  function goHome(e) {
    if (e && e.preventDefault) e.preventDefault()
    clearAddressBar()
    setCapsuleToken('')
    capsuleFetched.current = ''
    setView('home')
    window.scrollTo(0, 0)
    emit('warp:end')
    emit('home')
  }

  // The button on the "Email verified" page: carry on where the visitor left off
  function continueFromVerify() {
    const id = identity || lsJson('capsuleIdentity')
    if (!id || !id.token) {
      goHome()
      return
    }
    clearAddressBar()
    setIdentity(id)
    setChangingEmail(false)
    setEmailCheck({ status: 'idle' })
    setStatus('idle')
    setErrorMsg('')
    setStep(lsGet('capsuleName') ? 2 : 0)
    setView('seal')
    window.scrollTo(0, 0)
    emit('warp:end')
  }

  // ----- Javas: sharpen -----
  async function askJavas() {
    const text = prediction.trim()
    if (text.length < 5) {
      setJavas({ status: 'error', data: null, msg: 'Write a prediction first, then ask Javas.' })
      return
    }
    if (text.length > JAVAS_MAX) {
      setJavas({
        status: 'error',
        data: null,
        msg: 'Javas works with up to ' + JAVAS_MAX + ' characters. Trim yours a little first.',
      })
      return
    }

    setJavas({ status: 'loading', data: null, msg: '' })
    const r = await callJavas({ mode: 'sharpen', prediction: text })
    if (r.error) {
      setJavas({ status: 'error', data: null, msg: r.error })
      return
    }
    const data = r.data
    if (data && data.ok === false) {
      const d = { refusal: data.javas || '' }
      setJavas({ status: 'done', data: d, msg: '' })
      if (d.refusal) javasSay(d.refusal, { priority: 'high', id: 'quip' })
      return
    }
    if (!data || !data.refined) {
      setJavas({
        status: 'error',
        data: null,
        msg: 'Javas lost his train of thought. Please try again.',
      })
      return
    }
    setJavas({ status: 'done', data, msg: '' })
    if (data.javas) javasSay(data.javas, { priority: 'high', id: 'quip' })
  }

  function applyJavas(withDate) {
    const d = javas.data
    if (!d || !d.refined) return
    setPrediction(d.refined)
    if (d.date) setJavasDate(d.date)
    if (withDate && d.date) {
      setMode('date')
      setCustomDate(d.date)
    }
    setJavas({ status: 'idle', data: null, msg: '' })
    emit('applied')
  }

  function dismissJavas() {
    setJavas({ status: 'idle', data: null, msg: '' })
  }

  // ----- Javas: conversation about the prediction -----
  function handleChatReply(turnsSoFar, r) {
    let turns = turnsSoFar
    if (r.error || !r.data || !r.data.reply) {
      // put the visitor's last message back in the box so they can send it again
      const last = turns[turns.length - 1]
      if (last && last.role === 'user') {
        setChatInput(last.text)
        turns = turns.slice(0, -1)
      }
      setChat({
        open: true,
        busy: false,
        turns,
        done: false,
        error: r.error || 'Javas lost his train of thought. Please try again.',
      })
      return
    }
    const d = r.data
    setChat({
      open: true,
      busy: false,
      turns: [...turns, { role: 'javas', text: d.reply }],
      done: !!d.done,
      error: '',
    })
    javasSay(d.reply, { priority: 'high', id: 'chat', mood: d.mood })
  }

  async function openChat() {
    const text = prediction.trim()
    if (text.length < 5) {
      setJavas({ status: 'error', data: null, msg: 'Write a prediction first, then talk it over with Javas.' })
      return
    }
    if (text.length > JAVAS_MAX) {
      setJavas({
        status: 'error',
        data: null,
        msg: 'Javas works with up to ' + JAVAS_MAX + ' characters. Trim yours a little first.',
      })
      return
    }
    setJavas({ status: 'idle', data: null, msg: '' })
    setChat({ open: true, busy: true, turns: [], done: false, error: '' })
    const r = await callJavas({ mode: 'chat', prediction: text, messages: [] })
    handleChatReply([], r)
  }

  async function sendChat() {
    const msg = chatInput.trim()
    if (!msg || chat.busy || chat.done) return
    const turns = [...chat.turns, { role: 'user', text: msg }]
    setChatInput('')
    setChat({ ...chat, turns, busy: true, error: '' })
    const r = await callJavas({ mode: 'chat', prediction: prediction.trim(), messages: turns })
    handleChatReply(turns, r)
  }

  function closeChat() {
    setChat({ open: false, busy: false, turns: [], done: false, error: '' })
    setChatInput('')
  }

  function toggleListen() {
    const nextOn = !listen
    setListen(nextOn)
    lsSet('javasListen', nextOn ? 'on' : 'off')
  }

  // ----- Email verification (step 2 of the flow) -----
  async function startCheck() {
    const p = problem(1)
    if (p) {
      setErrorMsg(p)
      emit('error')
      return
    }
    setErrorMsg('')
    const cleanEmail = email.trim().toLowerCase()

    // typing the address this browser already proved: nothing to check
    if (identity && cleanEmail === identity.email) {
      setChangingEmail(false)
      setEmail('')
      setEmail2('')
      setStep(2)
      return
    }

    setEmailCheck({ status: 'sending' })
    const { data, error } = await supabase.rpc('start_email_check', { p_email: cleanEmail })
    if (error || !data) {
      setEmailCheck({ status: 'idle' })
      setErrorMsg('Something went wrong. Please try again.')
      return
    }
    if (data.status === 'invalid') {
      setEmailCheck({ status: 'idle' })
      setErrorMsg('That address does not look right.')
      return
    }
    if (data.status === 'limited') {
      setEmailCheck({ status: 'idle' })
      setErrorMsg('Too many requests for now. Please try again in a while.')
      return
    }
    const pend = { email: cleanEmail, token: data.device_token, sentAt: Date.now() }
    lsSet('capsulePending', JSON.stringify(pend))
    setPending(pend)
    setWaitNow(Date.now())
    setEmailCheck({ status: 'idle' })
    emit('check_inbox')
  }

  function cancelCheck() {
    lsSet('capsulePending', '')
    setPending(null)
    setEmailCheck({ status: 'idle' })
    setErrorMsg('')
  }

  function useDifferentEmail() {
    setChangingEmail(true)
    setEmail('')
    setEmail2('')
    setErrorMsg('')
  }

  function keepEmail() {
    setChangingEmail(false)
    setEmail('')
    setEmail2('')
    setErrorMsg('')
  }

  // ----- Seal flow -----
  const revealAt = computeReveal(mode, amount, unit, customDate)
  const now = new Date()
  const valid = !!revealAt && revealAt > now
  const tooFar = !!revealAt && revealAt > addTime(now, 100, 'years')
  const daysAway = valid ? Math.ceil((revealAt - now) / 86400000) : 0

  // Javas: comment on the date someone picks (soon, far away, a decade)
  useEffect(() => {
    if (view === 'seal' && step === 3 && valid) emit('when', { days: daysAway })
  }, [view, step, valid, daysAway])

  function problem(s) {
    if (s === 0 && !name.trim()) return 'Tell us your name to continue.'
    if (s === 1) {
      if (identity && !changingEmail) return ''
      if (!/^\S+@\S+\.\S+$/.test(email.trim())) return 'Enter a valid email address.'
      if (email.trim().toLowerCase() !== email2.trim().toLowerCase()) {
        return 'The two email addresses do not match. Type the second one again.'
      }
    }
    if (s === 2) {
      if (kind === 'prediction') {
        if (!prediction.trim()) return 'Write your prediction first.'
      } else {
        const copy = KIND_COPY[kind]
        if (!memories.some((m) => m.kind === copy.need)) return copy.missing
      }
    }
    if (s === 3) {
      if (!revealAt) return 'Choose when your capsule should return.'
      if (!valid) return 'The date must be in the future.'
      if (tooFar) return 'Please choose a date within the next 100 years.'
    }
    return ''
  }

  function next() {
    const p = problem(step)
    if (p) {
      setErrorMsg(p)
      emit('error')
      return
    }
    setErrorMsg('')
    setStep(step + 1)
  }

  function back() {
    setErrorMsg('')
    setStep(Math.max(0, step - 1))
  }

  function onEnter(e) {
    if (e.key === 'Enter') {
      e.preventDefault()
      next()
    }
  }

  async function handleSubmit() {
    const p = problem(0) || problem(2) || problem(3)
    if (p) {
      setErrorMsg(p)
      emit('error')
      return
    }
    if (!identity) {
      setErrorMsg('Please confirm your email first.')
      setStep(1)
      return
    }
    setErrorMsg('')
    setStatus('sending')

    const { data, error } = await supabase.rpc('seal_capsule', {
      p_device_token: identity.token,
      p_name: name.trim(),
      p_prediction: prediction.trim(),
      p_reveal_at: revealAt.toISOString(),
      p_kind: kind,
    })

    if (error || !data || data.status !== 'ok') {
      setStatus('idle')
      emit('error')
      if (data && data.status === 'unverified') {
        lsSet('capsuleIdentity', '')
        setIdentity(null)
        setStep(1)
        setErrorMsg('Your email needs confirming again.')
      } else if (data && data.status === 'limited') {
        setErrorMsg('That is a lot of capsules for one day. Please try again tomorrow.')
      } else {
        setErrorMsg('Something went wrong. Please try again.')
      }
      return
    }

    const token = data.capsule_token || ''

    // photos, videos and voice notes go into the capsule's private folder
    if (memories.length && token) {
      setUploadInfo({ busy: true, at: 0, total: memories.length, failed: [] })
      const failed = await uploadMemories(token, memories, (at, total) =>
        setUploadInfo({ busy: true, at, total, failed: [] })
      )
      setUploadInfo({ busy: false, at: memories.length, total: memories.length, failed })
    }

    const dateText = formatLong(revealAt)
    setSealedOn(dateText)
    setSealedToken(token)
    setStatus('done')
    emit('launched', { name: name.trim(), date: dateText })
  }

  // try the files that did not upload again
  async function retryUploads() {
    if (!sealedToken || !uploadInfo.failed.length) return
    const todo = uploadInfo.failed
    setUploadInfo({ busy: true, at: 0, total: todo.length, failed: [] })
    const failed = await uploadMemories(sealedToken, todo, (at, total) =>
      setUploadInfo({ busy: true, at, total, failed: [] })
    )
    setUploadInfo({ busy: false, at: todo.length, total: todo.length, failed })
  }

  // open the capsule page for the capsule that was just sealed
  function openCapsule() {
    if (!sealedToken) return
    try {
      window.history.pushState({}, '', '?capsule=' + sealedToken)
    } catch (e) {
      /* ignore */
    }
    capsuleFetched.current = ''
    setCapsule({ status: 'working' })
    setCapsuleToken(sealedToken)
    setView('capsule')
    window.scrollTo(0, 0)
  }

  function reset() {
    const keepName = lsGet('capsuleName')
    setName(keepName)
    setStep(identity && keepName ? 2 : 0)
    setPrediction('')
    setMode('duration')
    setAmount('1')
    setUnit('years')
    setCustomDate('')
    setStatus('idle')
    setErrorMsg('')
    setSealedToken('')
    setChangingEmail(false)
    clearMemories()
    setUploadInfo({ busy: false, at: 0, total: 0, failed: [] })
    setJavas({ status: 'idle', data: null, msg: '' })
    setJavasDate('')
    closeChat()
    lastReacted.current = ''
    reactCount.current = 0
  }

  function controls(label, hideNext) {
    const action = step === 4 ? handleSubmit : step === 1 && !returning ? startCheck : next
    return (
      <>
        {errorMsg && <p className="error mono">{errorMsg}</p>}
        <div className="nav-row">
          {step > 0 && (
            <button type="button" className="link-back mono" onClick={back}>
              ← Back
            </button>
          )}
          {!hideNext && (
            <button
              type="button"
              className="btn-star"
              onClick={action}
              disabled={status === 'sending' || emailCheck.status === 'sending'}
            >
              {status === 'sending'
                ? uploadInfo.busy
                  ? 'Uploading ' + uploadInfo.at + ' of ' + uploadInfo.total + '...'
                  : 'Launching...'
                : emailCheck.status === 'sending'
                  ? 'Sending...'
                  : label}
            </button>
          )}
        </div>
      </>
    )
  }

  function hearButton() {
    return (
      <button
        type="button"
        className="when-chip"
        onClick={() =>
          javasSay((javas.data && (javas.data.refusal || javas.data.javas)) || '', {
            priority: 'force',
            id: 'quip',
          })
        }
      >
        ▶ Hear Javas
      </button>
    )
  }

  // "Sealing as Mike · email · Change" strip shown on the later steps
  function whoStrip() {
    if (!identity) return null
    return (
      <div className="as-who mono">
        <span>
          Sealing as <b>{name.trim() || 'you'}</b> · {identity.email}
        </span>
        <button
          type="button"
          className="link-quiet"
          onClick={() => {
            setErrorMsg('')
            setStep(0)
          }}
        >
          Change
        </button>
      </div>
    )
  }

  // The message step of a video, photo or voice capsule: only that kind of picker, and an optional note
  function renderMediaStep() {
    const copy = KIND_COPY[kind]
    return (
      <div className="stage" key={'s2-' + kind}>
        {whoStrip()}
        <div className="step-kicker mono">{copy.kicker}</div>
        <h2 className="q">{copy.title}</h2>
        <p className="q-sub">{copy.sub}</p>

        <div className={'only-' + kind}>
          <MemoryPicker items={memories} setItems={setMemories} />
        </div>

        <div className="note-field">
          <label className="mono" htmlFor="kind-note">Add a note or a prediction · optional</label>
          <div className="big-field">
            <textarea
              id="kind-note"
              className="big-input area small"
              rows={3}
              value={prediction}
              onChange={(e) => setPrediction(e.target.value)}
              placeholder="Anything you want to tell future you..."
            />
            <div className="underline" />
          </div>
        </div>

        {controls('Continue →')}
      </div>
    )
  }

  function renderStep() {
    if (step === 0) {
      return (
        <div className="stage" key="s0">
          <div className="step-kicker mono">01 / 05 · Sender</div>
          <h2 className="q">First, who is <em>sending</em> this?</h2>
          <p className="q-sub">Your name, so future you remembers who made the call.</p>
          <div className="big-field">
            <input
              className="big-input"
              autoFocus
              value={name}
              onChange={(e) => setName(e.target.value)}
              onKeyDown={onEnter}
              placeholder="Your name"
            />
            <div className="underline" />
          </div>
          {controls('Continue →')}
        </div>
      )
    }

    if (step === 1) {
      // 1) a check is in progress: waiting for the link in the email to be clicked
      if (waiting) {
        const verified = emailCheck.status === 'verified'
        const canResend = !verified && !!pending && waitNow - (pending.sentAt || 0) > 45000
        return (
          <div className="stage" key="s1-wait">
            <div className="step-kicker mono">02 / 05 · Destination</div>
            <h2 className="q">
              {verified ? (
                <>Email <em>verified</em>.</>
              ) : (
                <>Check your <em>inbox</em>.</>
              )}
            </h2>
            <div className="wait">
              {verified ? <div className="wait-check">✓</div> : <div className="wait-orbit"><i /></div>}
              <div>
                {verified ? (
                  <>
                    <h3>Confirmed.</h3>
                    <p>Taking you on.</p>
                  </>
                ) : (
                  <>
                    <h3>Waiting for your click</h3>
                    <p>
                      We sent a link to <b>{pending ? pending.email : ''}</b>. Press the button in the
                      email and this page unlocks by itself. It should arrive within seconds.
                    </p>
                    <p className="wait-tip mono">
                      Not in your inbox? Look in Spam, open the email, and press “Not spam”. After
                      that, ours arrive in your inbox.
                    </p>
                    <div className="javas-actions">
                      {canResend && (
                        <button type="button" className="when-chip" onClick={startCheck}>
                          Send it again
                        </button>
                      )}
                      <button type="button" className="when-chip" onClick={cancelCheck}>
                        Wrong address? Change it
                      </button>
                    </div>
                  </>
                )}
              </div>
            </div>
            {controls('Continue →', true)}
          </div>
        )
      }

      // 2) this browser already proved an email: just continue (or switch address)
      if (returning) {
        return (
          <div className="stage" key="s1-back">
            <div className="step-kicker mono">02 / 05 · Destination</div>
            <h2 className="q">Welcome <em>back</em>.</h2>
            <p className="q-sub">Your capsule will be delivered to the address you already confirmed.</p>
            <div className="who">
              <span className="mono">Sending as</span>
              <b>{identity.email}</b>
              <span className="ok mono">✓ verified</span>
            </div>
            {controls('Continue →')}
            <div style={{ marginTop: 14 }}>
              <button type="button" className="link-quiet" onClick={useDifferentEmail}>
                Use a different email
              </button>
            </div>
          </div>
        )
      }

      // 3) a new address: type it twice
      return (
        <div className="stage" key="s1-new">
          <div className="step-kicker mono">02 / 05 · Destination</div>
          <h2 className="q">Where should it <em>find you</em>?</h2>
          <p className="q-sub">
            Your capsule will be delivered here on the day. We will send you a link to confirm the
            address is really yours. It is never shown publicly.
          </p>
          <div className="big-field">
            <input
              className="big-input"
              type="email"
              autoFocus
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault()
                  if (email2Ref.current) email2Ref.current.focus()
                }
              }}
              placeholder="you@example.com"
            />
            <div className="underline" />
          </div>
          <div className="big-field" style={{ marginTop: 22 }}>
            <input
              ref={email2Ref}
              className="big-input"
              type="email"
              autoComplete="off"
              value={email2}
              onChange={(e) => setEmail2(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault()
                  startCheck()
                }
              }}
              onPaste={(e) => e.preventDefault()}
              placeholder="Type it once more"
            />
            <div className="underline" />
          </div>
          {controls('Send me the link →')}
          {identity && changingEmail && (
            <div style={{ marginTop: 14 }}>
              <button type="button" className="link-quiet" onClick={keepEmail}>
                Keep using {identity.email}
              </button>
            </div>
          )}
        </div>
      )
    }

    if (step === 2) {
      // a video, photo or voice capsule has its own message step
      if (kind !== 'prediction') return renderMediaStep()

      // the original text prediction step
      return (
        <div className="stage" key="s2">
          {whoStrip()}
          <div className="step-kicker mono">03 / 05 · Message</div>
          <h2 className="q">What do you <em>predict</em>?</h2>
          <p className="q-sub">Be bold. Be specific. Future you will want the details.</p>
          <div className="big-field">
            <textarea
              className="big-input area"
              rows={4}
              autoFocus
              value={prediction}
              onChange={(e) => {
                setPrediction(e.target.value)
                emit('prediction', { len: e.target.value.length })
              }}
              placeholder="By then, I think..."
            />
            <div className="underline" />
          </div>

          <div className="javas">
            <div className="javas-row">
              <button
                type="button"
                className="javas-btn"
                onClick={askJavas}
                disabled={javas.status === 'loading'}
              >
                <span className="javas-spark">✦</span>
                {javas.status === 'loading' ? 'Javas is thinking...' : 'Sharpen with Javas'}
              </button>

              <button
                type="button"
                className="javas-btn ghost"
                onClick={openChat}
                disabled={chat.busy}
              >
                Talk it over with Javas
              </button>

              <button
                type="button"
                className={listen ? 'javas-listen on mono' : 'javas-listen mono'}
                onClick={toggleListen}
                aria-pressed={listen}
                title="Javas reacts to your prediction after you pause typing"
              >
                <span className="dot" />
                <span>Javas reacts on his own · {listen ? 'on' : 'off'}</span>
              </button>
            </div>

            <span className="javas-hint block mono">
              Optional · these send your text to an AI · {prediction.trim().length}/{JAVAS_MAX}
            </span>

            {javas.status === 'error' && <p className="javas-error mono">{javas.msg}</p>}

            {javas.status === 'done' && javas.data && (
              <div className="javas-reply">
                <div className="javas-label mono">
                  <span>Javas · Transmission</span>
                </div>

                {javas.data.refusal ? (
                  <>
                    <p className="javas-quip">{javas.data.refusal}</p>
                    <div className="javas-actions">
                      {hearButton()}
                      <button type="button" className="when-chip" onClick={dismissJavas}>
                        Got it
                      </button>
                    </div>
                  </>
                ) : (
                  <>
                    <p className="javas-refined">{javas.data.refined}</p>
                    {javas.data.date && (
                      <p className="javas-meta">
                        <b>Check it on {formatLong(new Date(javas.data.date + 'T08:00:00'))}.</b>{' '}
                        {javas.data.reason}
                      </p>
                    )}
                    {javas.data.javas && (
                      <p className="javas-quip">“{javas.data.javas}”</p>
                    )}
                    <div className="javas-actions">
                      <button
                        type="button"
                        className="when-chip active"
                        onClick={() => applyJavas(false)}
                      >
                        Use this version
                      </button>
                      {javas.data.date && (
                        <button
                          type="button"
                          className="when-chip"
                          onClick={() => applyJavas(true)}
                        >
                          Use version + date
                        </button>
                      )}
                      {hearButton()}
                      <button type="button" className="when-chip" onClick={dismissJavas}>
                        Keep mine
                      </button>
                    </div>
                  </>
                )}
              </div>
            )}

            {chat.open && (
              <div className="javas-chat">
                <div className="javas-label mono">
                  <span>Javas · Conversation</span>
                </div>

                <div className="chat-log">
                  {chat.turns.map((t, i) => (
                    <div key={i} className={'chat-line ' + t.role}>
                      <span className="mono">{t.role === 'javas' ? 'Javas' : 'You'}</span>
                      <p>{t.text}</p>
                    </div>
                  ))}
                  {chat.busy && (
                    <div className="chat-line javas">
                      <span className="mono">Javas</span>
                      <p className="chat-typing">thinking...</p>
                    </div>
                  )}
                </div>

                {!chat.done ? (
                  <div className="big-field">
                    <input
                      className="big-input small"
                      value={chatInput}
                      maxLength={200}
                      onChange={(e) => setChatInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault()
                          sendChat()
                        }
                      }}
                      placeholder="Reply to Javas..."
                    />
                    <div className="underline" />
                  </div>
                ) : (
                  <p className="javas-meta">
                    That is all from me. The rest, I suspect, is up to time.
                  </p>
                )}

                {chat.error && <p className="javas-error mono">{chat.error}</p>}

                <div className="javas-actions" style={{ marginTop: 16 }}>
                  {!chat.done && (
                    <button
                      type="button"
                      className="when-chip active"
                      onClick={sendChat}
                      disabled={chat.busy}
                    >
                      Send
                    </button>
                  )}
                  <button type="button" className="when-chip" onClick={closeChat}>
                    End chat
                  </button>
                </div>
              </div>
            )}
          </div>

          {controls('Continue →')}
        </div>
      )
    }

    if (step === 3) {
      return (
        <div className="stage" key="s3">
          {whoStrip()}
          <div className="step-kicker mono">04 / 05 · Return date</div>
          <h2 className="q">When should it <em>return</em>?</h2>
          <p className="q-sub">Any moment you like. A week, 47 days, a decade.</p>

          {mode === 'duration' ? (
            <div className="sentence">
              <span>Open it in</span>
              <input
                className="big-num"
                type="number"
                min="1"
                max="100"
                autoFocus
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                onKeyDown={onEnter}
              />
              <span className="unit-wrap">
                <select
                  className="big-unit"
                  value={unit}
                  onChange={(e) => setUnit(e.target.value)}
                >
                  {UNITS.map((u) => (
                    <option key={u} value={u}>
                      {Number(amount) === 1 ? u.slice(0, -1) : u}
                    </option>
                  ))}
                </select>
              </span>
            </div>
          ) : (
            <div className="big-field">
              <input
                className="big-input"
                type="date"
                autoFocus
                min={tomorrowString()}
                value={customDate}
                onChange={(e) => setCustomDate(e.target.value)}
                onKeyDown={onEnter}
              />
              <div className="underline" />
            </div>
          )}

          <div className="when-chips">
            {javasDate && (
              <button
                type="button"
                className={
                  mode === 'date' && customDate === javasDate
                    ? 'when-chip javas-chip active'
                    : 'when-chip javas-chip'
                }
                onClick={() => {
                  setMode('date')
                  setCustomDate(javasDate)
                }}
              >
                ✦ Javas suggests {formatShort(javasDate)}
              </button>
            )}
            {PRESETS.map((p) => (
              <button
                type="button"
                key={p.label}
                className={
                  mode === 'duration' && Number(amount) === p.n && unit === p.unit
                    ? 'when-chip active'
                    : 'when-chip'
                }
                onClick={() => {
                  setMode('duration')
                  setAmount(String(p.n))
                  setUnit(p.unit)
                }}
              >
                {p.label}
              </button>
            ))}
            <button
              type="button"
              className={mode === 'date' ? 'when-chip active' : 'when-chip'}
              onClick={() => setMode(mode === 'date' ? 'duration' : 'date')}
            >
              {mode === 'date' ? 'Use a duration' : 'Exact date ✦'}
            </button>
          </div>

          {valid && (
            <div className="when-date">
              <span className="mono">Returns on</span>
              <b>{formatLong(revealAt)}</b>
              <small>
                {daysAway === 1 ? 'tomorrow' : 'in ' + daysAway.toLocaleString() + ' days'}
              </small>
            </div>
          )}

          {controls('Continue →')}
        </div>
      )
    }

    return (
      <div className="stage" key="s4">
        {whoStrip()}
        <div className="step-kicker mono">05 / 05 · Launch</div>
        <h2 className="q">Ready for <em>launch</em>.</h2>
        <p className="q-sub">One last look. Once it is sealed, there is no peeking.</p>

        <div className="review">
          <div className="review-line">
            <span className="mono">From</span>
            <b>{name}</b>
          </div>
          <div className="review-line">
            <span className="mono">Email</span>
            <b>{identity ? identity.email : ''}</b>
          </div>
          <div className="review-line">
            <span className="mono">Returns</span>
            <b>{valid ? formatLong(revealAt) : ''}</b>
          </div>
          {memories.length > 0 && (
            <div className="review-line">
              <span className="mono">Sealed inside</span>
              <b>{memoryLine(memories)}</b>
            </div>
          )}
          {(kind === 'prediction' || prediction.trim()) && (
            <div className="review-quote">
              <span className="mono">{kind === 'prediction' ? 'Your prediction' : 'Your note'}</span>
              <p className="sealed-text" style={{ filter: 'none', opacity: 1 }}>{prediction}</p>
            </div>
          )}
        </div>

        {controls('Launch capsule ✦')}
      </div>
    )
  }

  // ----- Loading screen (nothing else is shown until everything is ready) -----
  if (!ready) {
    return (
      <div className="app">
        <div className="nebula" />
        <Starfield />
        <Loader progress={progress} out={false} />
      </div>
    )
  }

  return (
    <div className="app">
      <div className="nebula" />
      <Starfield />
      <JavasOrb />

      {/* NAV */}
      <nav className={scrolled ? 'nav scrolled' : 'nav'}>
        <a href="#" className="logo" onClick={goHome}>capsule<span>.</span></a>
        <div className="nav-links">
          {view === 'home' ? (
            <a href="#seal" className="btn-nav" onClick={(e) => startWarp(e, 'prediction')}>
              Seal a prediction
            </a>
          ) : (
            <a href="#" onClick={goHome}>← Back</a>
          )}
        </div>
      </nav>

      {view === 'home' && (
        <>
          {/* PAGE 1: HERO */}
          <section className="hero" ref={heroRef} onMouseMove={onHeroMove}>
            <div className="hero-bg-wrap" ref={bgRef}>
              <div className="hero-bg" />
            </div>
            <div className="hero-shade" />

            <svg
              className="orbits"
              viewBox="-700 -330 1400 660"
              preserveAspectRatio="xMidYMid slice"
              aria-hidden="true"
            >
              <defs>
                <linearGradient id="ring" x1="0" x2="1" y1="0" y2="0">
                  <stop offset="0" stopColor="#9fb4ff" stopOpacity="0" />
                  <stop offset="0.5" stopColor="#c8d4ff" stopOpacity="0.38" />
                  <stop offset="1" stopColor="#9fb4ff" stopOpacity="0" />
                </linearGradient>
                <radialGradient id="sat">
                  <stop offset="0" stopColor="#ffffff" />
                  <stop offset="0.25" stopColor="#c7d4ff" stopOpacity="0.85" />
                  <stop offset="1" stopColor="#7d6bff" stopOpacity="0" />
                </radialGradient>
              </defs>
              <g transform="rotate(-12)">
                <ellipse rx="640" ry="190" fill="none" stroke="url(#ring)" strokeWidth="1.2" />
                <circle r="15" fill="url(#sat)">
                  <animateMotion
                    dur="46s"
                    repeatCount="indefinite"
                    path="M -640 0 A 640 190 0 1 1 640 0 A 640 190 0 1 1 -640 0"
                  />
                </circle>
              </g>
              <g transform="rotate(9)">
                <ellipse rx="430" ry="125" fill="none" stroke="url(#ring)" strokeWidth="1" />
                <circle r="11" fill="url(#sat)">
                  <animateMotion
                    dur="30s"
                    repeatCount="indefinite"
                    path="M -430 0 A 430 125 0 1 0 430 0 A 430 125 0 1 0 -430 0"
                  />
                </circle>
              </g>
            </svg>

            <div className="hero-glow" />

            <div className="hero-inner">
              <div className="tag mono"><i /> Free · Private · No ads</div>

              <h1>
                <span className="word"><span style={{ animationDelay: '0.1s' }}>Predict.</span></span>{' '}
                <span className="word"><span style={{ animationDelay: '0.3s' }}>Forget.</span></span>{' '}
                <span className="word accent"><span style={{ animationDelay: '0.5s' }}>Remember.</span></span>
              </h1>

              <p className="hero-sub">
                Seal your boldest calls in a time capsule and send them into orbit.
                Choose when they return, whether that is next week or ten years from
                now, and we will bring them back to you on the day.
              </p>

              <div className="hero-cta">
                <a className="btn-star" href="#seal" onClick={(e) => startWarp(e, 'prediction')}>
                  Seal a prediction
                </a>
                <a className="btn-ghost" href="#showcase">See more ways</a>
              </div>
            </div>

            <a className="scroll-cue" href="#showcase" aria-label="Scroll down">
              <span />
            </a>
          </section>

          {/* PAGE 2: THREE WAYS TO SEAL A CAPSULE */}
          <section className="showcase" id="showcase">
            <div className="eyebrow mono">Sealed · In orbit</div>
            <h2>Launch it into the <em>future</em></h2>
            <p className="lead">
              A video, your photos or a voice note. Add a note or a prediction to any of
              them if you like. Everything is sealed and hidden until the day you chose
              arrives. Then it comes back to you.
            </p>

            <Showcase onPick={(k, e) => startWarp(e, k)} />

            <a className="btn-star" href="#seal" onClick={(e) => startWarp(e, 'prediction')}>
              Or just write a prediction
            </a>
          </section>

          <footer className="footer">
            <span className="logo">capsule<span>.</span></span>
            <span className="mono">Seal it · Forget it · Be proven right</span>
          </footer>
        </>
      )}

      {/* PAGE OPENED FROM "CONFIRM MY EMAIL" */}
      {view === 'verify' && (
        <main className="seal-page arrive">
          <VerifiedScreen state={verifyState} canContinue={!!identity} onContinue={continueFromVerify} />
        </main>
      )}

      {/* THE CAPSULE PAGE */}
      {view === 'capsule' && (
        <main className="seal-page arrive">
          <ConfirmScreen result={capsule} token={capsuleToken} onHome={goHome} />
        </main>
      )}

      {/* SEAL FLOW */}
      {view === 'seal' && (
        <main className="seal-page arrive">
          <div className="step-ghost" aria-hidden="true">
            {status === 'done' ? '✦' : '0' + (step + 1)}
          </div>

          {status === 'done' ? (
            <div className="launch" key="done">
              <div className="capsule-ship" aria-hidden="true" />
              <div className="launch-text">
                <div className="step-kicker mono">Launch complete</div>
                <h2 className="q">Your capsule is <em>in orbit</em>.</h2>
                <p className="q-sub" style={{ marginBottom: 0 }}>It returns on</p>
                <div className="sealed-date">{sealedOn}</div>

                <div className="tracker">
                  <div className="tr-step done">
                    <i>✓</i>
                    <div>
                      <b>Email verified</b>
                      <small>{identity ? identity.email : ''}</small>
                    </div>
                  </div>
                  <div className="tr-line" />
                  <div className="tr-step done">
                    <i>✓</i>
                    <div>
                      <b>Capsule sealed</b>
                      <small>Returns {sealedOn}</small>
                    </div>
                  </div>
                  <div className="tr-line" />
                  <div className="tr-step now">
                    <i>3</i>
                    <div>
                      <b>Receipt on its way</b>
                      <small>Check your inbox in a moment</small>
                    </div>
                  </div>
                </div>

                {uploadInfo.total > 0 && (
                  <p className="q-sub" style={{ marginTop: 18, marginBottom: 0 }}>
                    {uploadInfo.failed.length === 0
                      ? 'Sealed inside: ' + memoryLine(memories) + '.'
                      : uploadInfo.failed.length +
                        (uploadInfo.failed.length === 1 ? ' file' : ' files') +
                        ' could not be uploaded. Your capsule is safe.'}
                  </p>
                )}
                {uploadInfo.failed.length > 0 && (
                  <div className="nav-row">
                    <button
                      type="button"
                      className="btn-ghost"
                      onClick={retryUploads}
                      disabled={uploadInfo.busy}
                    >
                      {uploadInfo.busy
                        ? 'Uploading ' + uploadInfo.at + ' of ' + uploadInfo.total + '...'
                        : 'Try those again'}
                    </button>
                  </div>
                )}

                <p className="q-sub" style={{ marginTop: 18 }}>
                  We are emailing you a receipt with a link to your capsule page. Check your
                  spam folder if it does not arrive within a few minutes.
                </p>
                <div className="nav-row">
                  <button type="button" className="btn-star" onClick={openCapsule}>
                    View your capsule
                  </button>
                  <button type="button" className="btn-ghost" onClick={reset}>
                    Seal another capsule
                  </button>
                </div>
              </div>
            </div>
          ) : (
            renderStep()
          )}

          {status !== 'done' && <Constellation step={step} />}
        </main>
      )}

      {/* MUSIC: stays mounted on every page so it keeps playing as you move around */}
      <MusicPlayer show={view !== 'home'} />

      {/* TRANSITION OVERLAY: the time warp, or the photo or voice transition */}
      {warp && (
        <div
          className={'warp ' + warp}
          style={{ '--ox': origin.x + 'px', '--oy': origin.y + 'px' }}
          onClick={() => finishWarp(true)}
        >
          {warpKind === 'photo' && <PhotoFx />}
          {warpKind === 'voice' && <VoiceFx />}
          {warpKind === 'video' && <VideoFx />}
          {warpKind === 'warp' && (
            <>
              <video
                className="warp-video"
                src={warpUrl.current || '/warp.mp4'}
                autoPlay
                muted
                playsInline
                preload="auto"
                onTimeUpdate={(e) => {
                  const v = e.currentTarget
                  if (v.duration && v.currentTime > v.duration - 0.7) finishWarp(false)
                }}
                onEnded={() => finishWarp(false)}
                onError={() => finishWarp(true)}
              />
              <div className="warp-hint mono">Travelling through time</div>
            </>
          )}
        </div>
      )}

      {showLoader && <Loader progress={progress} out={ready} />}
    </div>
  )
}