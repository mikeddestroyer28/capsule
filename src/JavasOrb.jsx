import { useEffect, useRef, useState } from 'react'
import { VOICE_MODE, pickLine, fill } from './javasDirector'
import './javasPresence.css'

const MODES = ['voice', 'captions', 'quiet']
const MODE_LABEL = { voice: 'Voice on', captions: 'Captions only', quiet: 'Quiet' }
const EXTS = ['mp3', 'wav', 'm4a', 'ogg'] // recorded files may use any of these

// Javas's live AI replies (the chat) cannot be pre-recorded, so they use the browser's voice.
// Set this to false if you would rather show those replies as captions only.
const SPEAK_AI_LINES = true

const MIN_GAP = 9000 // ms between ordinary lines
const MAX_LINES = 12 // ordinary lines per visit
const TYPING_QUIET = 2800 // ms after the last keystroke before he may speak
const IDLE_AFTER = 26000 // ms of no activity before a gentle nudge

// Choose the best-sounding English voice this browser has
function pickVoice() {
  try {
    const voices = window.speechSynthesis.getVoices() || []
    const english = voices.filter((v) => /^en/i.test(v.lang))
    if (!english.length) return null
    const score = (v) => {
      let s = 0
      if (/natural|neural|online/i.test(v.name)) s += 50
      if (/en-GB/i.test(v.lang)) s += 20
      if (/(ryan|thomas|george|arthur|oliver|daniel|alfie|elliot|noah|david|mark|guy|andrew|brian)/i.test(v.name)) s += 12
      if (/(zira|hazel|susan|libby|sonia|aria|jenny|female)/i.test(v.name)) s -= 8
      if (v.localService) s += 6
      if (/google/i.test(v.name)) s -= 4 // online Google voices sometimes fail silently
      return s
    }
    return english.slice().sort((a, b) => score(b) - score(a))[0]
  } catch (e) {
    return null
  }
}

export default function JavasOrb() {
  const [mode, setMode] = useState(() => {
    try {
      const m = localStorage.getItem('javasMode')
      return MODES.includes(m) ? m : 'voice'
    } catch (e) {
      return 'voice'
    }
  })
  const [caption, setCaption] = useState('')
  const [speaking, setSpeaking] = useState(false)
  const [showLabel, setShowLabel] = useState(false)

  const modeRef = useRef(mode)
  const audioRef = useRef(null)
  const captionTimer = useRef(null)
  const labelTimer = useRef(null)
  // true = recorded voice files are available, false = browser voice, null = still checking
  const packRef = useRef(VOICE_MODE === 'always' ? true : VOICE_MODE === 'never' ? false : null)
  const S = useRef({
    view: 'home',
    step: 0,
    name: '',
    blocked: false,
    unlocked: false,
    pending: null,
    speakingNow: false,
    spoken: 0,
    lastSpoke: 0,
    lastTyping: 0,
    lastActivity: Date.now(),
    done: {},
    lastIdx: {},
    errors: [],
    timers: {},
    obs: null,
  })

  function setPack(v) {
    packRef.current = v
    window.__javasPack = v === true
  }

  function hideCaptionLater(ms) {
    clearTimeout(captionTimer.current)
    captionTimer.current = setTimeout(() => setCaption(''), ms)
  }

  function stopAll() {
    try {
      if (audioRef.current) {
        audioRef.current.pause()
        audioRef.current = null
      }
    } catch (e) {
      /* ignore */
    }
    try {
      if ('speechSynthesis' in window) window.speechSynthesis.cancel()
    } catch (e) {
      /* ignore */
    }
    S.current.speakingNow = false
    setSpeaking(false)
  }

  // Say a line out loud
  function speakText(text, id, dynamic) {
    const st = S.current
    stopAll()

    const finish = () => {
      st.speakingNow = false
      setSpeaking(false)
      hideCaptionLater(2200)
    }

    // the browser's own voice (used for fresh AI-written lines, and when there are no recordings)
    const tts = (useDefaultVoice) => {
      if (!('speechSynthesis' in window)) {
        finish()
        return
      }
      const speak = () => {
        try {
          const u = new SpeechSynthesisUtterance(text)
          if (!useDefaultVoice) {
            const v = pickVoice()
            if (v) {
              u.voice = v
              u.lang = v.lang
            }
          }
          u.rate = 1
          u.pitch = 1
          u.volume = 1
          u.onstart = () => {
            st.speakingNow = true
            setSpeaking(true)
          }
          u.onend = finish
          u.onerror = (ev) => {
            const why = ev && ev.error
            if (why === 'not-allowed') {
              st.pending = { text, id, dynamic }
              finish()
            } else if (why === 'canceled' || why === 'interrupted') {
              /* another line took over */
            } else if (!useDefaultVoice) {
              tts(true) // that voice failed: try again with the browser's default
            } else {
              finish()
            }
          }
          window.speechSynthesis.cancel()
          setTimeout(() => {
            try {
              window.speechSynthesis.speak(u)
            } catch (e) {
              finish()
            }
          }, 80)
        } catch (e) {
          finish()
        }
      }

      // some browsers load their voice list a moment late
      if ((window.speechSynthesis.getVoices() || []).length || useDefaultVoice) {
        speak()
      } else {
        let done = false
        const go = () => {
          if (done) return
          done = true
          try {
            window.speechSynthesis.removeEventListener('voiceschanged', go)
          } catch (e) {
            /* ignore */
          }
          speak()
        }
        try {
          window.speechSynthesis.addEventListener('voiceschanged', go)
        } catch (e) {
          /* ignore */
        }
        setTimeout(go, 700)
      }
    }

    // plays public/javas/<id>.mp3 (or .wav .m4a .ogg); a missing file means captions only
    const playFile = (i) => {
      if (!id || i >= EXTS.length) {
        finish()
        return
      }
      const a = new Audio('/javas/' + id + '.' + EXTS[i])
      audioRef.current = a
      let moved = false
      const tryNext = () => {
        if (moved) return
        moved = true
        if (audioRef.current === a) playFile(i + 1)
      }
      a.onended = finish
      a.onerror = tryNext
      a.play()
        .then(() => {
          st.speakingNow = true
          setSpeaking(true)
        })
        .catch((err) => {
          if (err && err.name === 'NotAllowedError') {
            st.pending = { text, id, dynamic }
            finish()
          } else {
            tryNext()
          }
        })
    }

    // fresh AI-written lines can only use the browser voice
    if (dynamic) {
      if (!SPEAK_AI_LINES) {
        finish()
        return
      }
      tts(false)
      return
    }
    // lines from the script use the recording when there is one
    if (packRef.current === true) {
      playFile(0)
      return
    }
    tts(false)
  }

  // The rulebook: decides whether Javas speaks right now
  function say(moment, opts) {
    const o = opts || {}
    const st = S.current
    const now = Date.now()
    const force = o.priority === 'force'
    const high = force || o.priority === 'high'

    if (modeRef.current === 'quiet' && !force) return 'quiet'
    if (st.blocked) return 'blocked'
    if (document.hidden && !force) return 'blocked'
    if (!high) {
      if (st.speakingNow) return 'busy'
      if (now - st.lastSpoke < MIN_GAP) return 'gap'
      if (st.spoken >= MAX_LINES) return 'cap'
      if (now - st.lastTyping < TYPING_QUIET) return 'typing'
    }

    let text = o.text
    let id = o.id
    if (!text) {
      const pick = pickLine(moment, st.lastIdx)
      if (!pick) return 'none'
      text = pick.text
      id = pick.id
    }
    text = fill(text, o.vars || { name: st.name })
    if (!text) return 'none'

    st.lastSpoke = now
    if (!force) st.spoken += 1
    setCaption(text)
    hideCaptionLater(Math.max(4500, text.length * 70))
    if (modeRef.current === 'voice' || force) speakText(text, id, !!o.dynamic)
    return 'ok'
  }

  function schedule(key, fn, ms) {
    const t = S.current.timers
    clearTimeout(t[key])
    t[key] = setTimeout(fn, ms)
  }

  // Try to say a line once; if he is busy or the visitor is typing, try again shortly
  function trySay(key, moment, opts, tries) {
    const st = S.current
    if (st.done[key]) return
    const r = say(moment, opts)
    if (r === 'ok') {
      st.done[key] = true
      return
    }
    if (tries > 0 && (r === 'typing' || r === 'gap' || r === 'busy' || r === 'blocked')) {
      schedule('retry:' + key, () => trySay(key, moment, opts, tries - 1), 2200)
    }
  }

  function clearRetries() {
    const t = S.current.timers
    Object.keys(t).forEach((k) => {
      if (k.indexOf('retry:') === 0) clearTimeout(t[k])
    })
  }

  function watchShowcase() {
    const st = S.current
    if (st.obs) {
      st.obs.disconnect()
      st.obs = null
    }
    schedule('watch', () => {
      const el = document.getElementById('showcase')
      if (!el || !('IntersectionObserver' in window)) return
      const obs = new IntersectionObserver(
        (entries) => {
          entries.forEach((en) => {
            if (en.isIntersecting) trySay('showcase', 'showcase', {}, 3)
          })
        },
        { threshold: 0.25 }
      )
      obs.observe(el)
      st.obs = obs
    }, 2600)
  }

  // Events sent by the website
  function onEvent(e) {
    const d = e.detail || {}
    const st = S.current

    if (d.type === 'home') {
      st.view = 'home'
      st.lastActivity = Date.now()
      let seen = false
      try {
        seen = localStorage.getItem('javasSeen') === '1'
        localStorage.setItem('javasSeen', '1')
      } catch (err) {
        /* ignore */
      }
      schedule('home', () => trySay('welcome', seen ? 'welcome_back' : 'welcome', {}, 4), 2300)
      watchShowcase()
    } else if (d.type === 'warp:start') {
      st.blocked = true
      stopAll()
      setCaption('')
      clearRetries()
      if (st.obs) {
        st.obs.disconnect()
        st.obs = null
      }
    } else if (d.type === 'warp:end') {
      st.blocked = false
    } else if (d.type === 'step') {
      st.view = 'seal'
      st.step = d.step
      if (d.name) st.name = d.name
      st.lastActivity = Date.now()
      clearRetries()
      schedule(
        'step',
        () => trySay('step_' + d.step, 'step_' + d.step, { vars: { name: st.name } }, 4),
        st.done.step_0 ? 900 : 1600
      )
    } else if (d.type === 'prediction') {
      if ((d.len || 0) >= 30) {
        schedule(
          'pred',
          () => {
            if (st.view === 'seal' && st.step === 2) trySay('pred', 'prediction_pause', {}, 1)
          },
          4200
        )
      }
    } else if (d.type === 'when') {
      const days = d.days || 0
      const key = days <= 7 ? 'when_soon' : days >= 3650 ? 'when_decade' : days >= 1095 ? 'when_long' : ''
      if (key) schedule('when', () => trySay(key, key, {}, 1), 2500)
    } else if (d.type === 'applied') {
      trySay('applied', 'applied', {}, 2)
    } else if (d.type === 'error') {
      const now = Date.now()
      st.errors = st.errors.filter((t) => now - t < 60000).concat(now)
      if (st.errors.length >= 2) {
        const k = 'error_' + Math.min(st.errors.length, 4)
        trySay(k, 'error_repeat', {}, 1)
      }
    } else if (d.type === 'launched') {
      st.name = d.name || st.name
      say('launched', { priority: 'high', vars: { name: st.name, date: d.date || '' } })
    } else if (d.type === 'music') {
      if (d.playing) schedule('music', () => trySay('music', 'music_on', {}, 2), 900)
    } else if (d.type === 'check_inbox') {
      say('check_inbox', { priority: 'high' })
    } else if (d.type === 'verified') {
      say('verified', { priority: 'high' })
    } else if (d.type === 'locked_in') {
      say('locked_in', { priority: 'high' })
    } else if (d.type === 'memory') {
      const mk = 'memory_' + (d.kind === 'audio' ? 'voice' : d.kind)
      schedule('memory', () => trySay(mk, mk, {}, 2), 900)
    }
  }

  // Lines the website wants him to say (like his replies in a conversation)
  function onSay(e) {
    const d = e.detail || {}
    if (!d.text) return
    say('custom', { text: d.text, id: d.id, priority: d.priority || 'high', dynamic: true })
  }

  useEffect(() => {
    modeRef.current = mode
  }, [mode])

  // Check whether recorded voice files exist (public/javas/welcome-1.mp3 etc.)
  useEffect(() => {
    window.__javasPack = packRef.current === true
    if (VOICE_MODE !== 'auto') return undefined
    let cancelled = false
    let i = 0
    const probe = () => {
      if (cancelled) return
      if (i >= EXTS.length) {
        setPack(false)
        return
      }
      const a = new Audio()
      a.preload = 'metadata'
      a.onloadedmetadata = () => {
        if (!cancelled) setPack(true)
      }
      a.onerror = () => {
        i += 1
        probe()
      }
      a.src = '/javas/welcome-1.' + EXTS[i]
    }
    probe()
    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    // some browsers only list their voices after being asked once
    try {
      window.speechSynthesis.getVoices()
    } catch (e) {
      /* ignore */
    }

    function onActivity() {
      const st = S.current
      st.lastActivity = Date.now()
      if (!st.unlocked) {
        st.unlocked = true
        if (st.pending && modeRef.current === 'voice') {
          const p = st.pending
          st.pending = null
          speakText(p.text, p.id, p.dynamic)
        }
      }
    }
    function onInput() {
      S.current.lastTyping = Date.now()
      S.current.lastActivity = Date.now()
    }
    function onScroll() {
      S.current.lastActivity = Date.now()
    }

    window.addEventListener('javas:event', onEvent)
    window.addEventListener('javas:say', onSay)
    window.addEventListener('pointerdown', onActivity, true)
    window.addEventListener('keydown', onActivity, true)
    window.addEventListener('input', onInput, true)
    window.addEventListener('scroll', onScroll, { passive: true })

    // gentle nudge when someone has been still for a while
    const iv = setInterval(() => {
      const st = S.current
      if (st.blocked || Date.now() - st.lastActivity < IDLE_AFTER) return
      if (st.view === 'seal') {
        if (typeof st.step === 'string' || st.step <= 4) trySay('idle_' + st.step, 'idle_' + st.step, {}, 0)
      } else {
        trySay('idle_home', 'idle_home', {}, 0)
      }
    }, 3000)

    return () => {
      window.removeEventListener('javas:event', onEvent)
      window.removeEventListener('javas:say', onSay)
      window.removeEventListener('pointerdown', onActivity, true)
      window.removeEventListener('keydown', onActivity, true)
      window.removeEventListener('input', onInput, true)
      window.removeEventListener('scroll', onScroll)
      clearInterval(iv)
      const st = S.current
      Object.keys(st.timers).forEach((k) => clearTimeout(st.timers[k]))
      if (st.obs) st.obs.disconnect()
      clearTimeout(captionTimer.current)
      clearTimeout(labelTimer.current)
      stopAll()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  function cycleMode() {
    const next = MODES[(MODES.indexOf(modeRef.current) + 1) % MODES.length]
    modeRef.current = next
    setMode(next)
    try {
      localStorage.setItem('javasMode', next)
    } catch (e) {
      /* ignore */
    }
    stopAll()
    setCaption('')
    setShowLabel(true)
    clearTimeout(labelTimer.current)
    labelTimer.current = setTimeout(() => setShowLabel(false), 2200)
    if (next === 'voice') {
      S.current.unlocked = true
      say('mode_voice', { priority: 'force' })
    }
  }

  const cls =
    'javas-presence ' +
    mode +
    (speaking ? ' speaking' : '') +
    (caption ? ' has-caption' : '') +
    (showLabel ? ' show-label' : '')

  return (
    <div className={cls}>
      <button
        type="button"
        className="javas-orb"
        onClick={cycleMode}
        aria-label={'Javas. ' + MODE_LABEL[mode] + '. Click to change.'}
        title="Javas · click to switch between voice, captions and quiet"
      >
        <span className="orb-core" />
        <span className="orb-ring r1" />
        <span className="orb-ring r2" />
      </button>
      <div className="javas-caption" aria-live="polite">
        <span className="jc-label mono">Javas{showLabel ? ' · ' + MODE_LABEL[mode] : ''}</span>
        {caption && <p className="jc-text">{caption}</p>}
      </div>
    </div>
  )
}