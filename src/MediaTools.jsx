import { useEffect, useRef, useState } from 'react'
import { supabase } from './supabase'

// How much a capsule can hold. (The database enforces its own limits too: see capsule_upload_ok.)
export const LIMITS = { photos: 6, audios: 3, videoMB: 40, videoSec: 90, audioSec: 180, totalMB: 80 }

const BUCKET = 'capsule-media'
const MB = 1024 * 1024

// the file types we store, and the ending each one gets
const EXT = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'video/mp4': 'mp4',
  'video/webm': 'webm',
  'video/quicktime': 'mov',
  'audio/webm': 'webm',
  'audio/mp4': 'm4a',
  'audio/mpeg': 'mp3',
  'audio/ogg': 'ogg',
  'audio/wav': 'wav',
  'audio/x-m4a': 'm4a',
}

function baseMime(t) {
  return String(t || '').split(';')[0].trim().toLowerCase()
}

function sizeText(bytes) {
  if (bytes >= MB) return (bytes / MB).toFixed(1) + ' MB'
  return Math.max(1, Math.round(bytes / 1024)) + ' KB'
}

function fmtTime(s) {
  return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0')
}

function makeItem(kind, file) {
  return { id: Math.random().toString(36).slice(2), kind, file, url: URL.createObjectURL(file) }
}

// "3 photos · 1 video · 2 voice notes"
export function countsLine(photos, videos, voices) {
  const parts = []
  if (photos > 0) parts.push(photos + (photos === 1 ? ' photo' : ' photos'))
  if (videos > 0) parts.push(videos + (videos === 1 ? ' video' : ' videos'))
  if (voices > 0) parts.push(voices + (voices === 1 ? ' voice note' : ' voice notes'))
  return parts.join(' · ')
}

export function memoryLine(items) {
  const n = { photo: 0, video: 0, audio: 0 }
  items.forEach((i) => {
    n[i.kind] += 1
  })
  return countsLine(n.photo, n.video, n.audio)
}

function loadImage(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file)
    const img = new Image()
    img.onload = () => {
      URL.revokeObjectURL(url)
      resolve(img)
    }
    img.onerror = () => {
      URL.revokeObjectURL(url)
      reject(new Error('bad image'))
    }
    img.src = url
  })
}

// Shrinks a photo to at most 1600 pixels on its long side (usually a few hundred KB)
async function shrinkImage(file) {
  const img = await loadImage(file)
  const scale = Math.min(1, 1600 / Math.max(img.naturalWidth, img.naturalHeight))
  const w = Math.max(1, Math.round(img.naturalWidth * scale))
  const h = Math.max(1, Math.round(img.naturalHeight * scale))
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, w, h)
  ctx.drawImage(img, 0, 0, w, h)
  const blob = await new Promise((res) => canvas.toBlob(res, 'image/jpeg', 0.82))
  if (!blob) throw new Error('could not shrink')
  const base = (file.name || 'photo').replace(/\.[^.]+$/, '')
  return new File([blob], base + '.jpg', { type: 'image/jpeg' })
}

function videoSeconds(url) {
  return new Promise((resolve) => {
    const v = document.createElement('video')
    const done = (n) => {
      clearTimeout(t)
      v.removeAttribute('src')
      resolve(n)
    }
    const t = setTimeout(() => done(0), 4000)
    v.preload = 'metadata'
    v.onloadedmetadata = () => done(v.duration)
    v.onerror = () => done(0)
    v.src = url
  })
}

// Sends each file into the capsule's private folder. Returns the ones that failed.
export async function uploadMemories(token, items, onProgress) {
  const failed = []
  for (let i = 0; i < items.length; i++) {
    const it = items[i]
    const mime = baseMime(it.file.type)
    const path = token + '/' + Date.now() + '-' + i + '.' + (EXT[mime] || 'bin')
    if (onProgress) onProgress(i + 1, items.length)
    try {
      const { error } = await supabase.storage
        .from(BUCKET)
        .upload(path, it.file, { contentType: mime, upsert: false, cacheControl: '3600' })
      if (error) failed.push(it)
    } catch (e) {
      failed.push(it)
    }
  }
  return failed
}

/* ---------- Recording a voice note or a short video message ---------- */
function Recorder({ kind, onDone, onCancel }) {
  const isVideo = kind === 'video'
  const max = isVideo ? LIMITS.videoSec : LIMITS.audioSec
  const [phase, setPhase] = useState('asking') // asking | ready | recording
  const [secs, setSecs] = useState(0)
  const [err, setErr] = useState('')
  const stream = useRef(null)
  const rec = useRef(null)
  const chunks = useRef([])
  const timer = useRef(null)
  const preview = useRef(null)
  const keep = useRef(true)

  useEffect(() => {
    let dead = false
    if (!navigator.mediaDevices || !window.MediaRecorder) {
      setErr('This browser cannot record here. Try Chrome, Edge or Safari, or add a file instead.')
      return undefined
    }
    const wanted = isVideo
      ? { video: { facingMode: 'user', width: { ideal: 960 }, height: { ideal: 540 } }, audio: true }
      : { audio: true }
    navigator.mediaDevices
      .getUserMedia(wanted)
      .then((s) => {
        if (dead) {
          s.getTracks().forEach((t) => t.stop())
          return
        }
        stream.current = s
        if (isVideo && preview.current) {
          preview.current.srcObject = s
          preview.current.play().catch(() => {})
        }
        setPhase('ready')
      })
      .catch(() => {
        setErr(
          'We could not use the ' +
            (isVideo ? 'camera and microphone' : 'microphone') +
            '. Check the permission in your browser.'
        )
      })
    return () => {
      dead = true
      clearInterval(timer.current)
      if (stream.current) stream.current.getTracks().forEach((t) => t.stop())
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // stop by itself at the time limit
  useEffect(() => {
    if (phase === 'recording' && secs >= max) stop()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [secs, phase])

  function start() {
    const types = isVideo
      ? ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm', 'video/mp4']
      : ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus']
    const mimeType =
      types.find((t) => window.MediaRecorder.isTypeSupported && window.MediaRecorder.isTypeSupported(t)) || ''
    const opts = isVideo
      ? { videoBitsPerSecond: 1200000, audioBitsPerSecond: 64000 }
      : { audioBitsPerSecond: 64000 }
    if (mimeType) opts.mimeType = mimeType

    let r
    try {
      r = new MediaRecorder(stream.current, opts)
    } catch (e) {
      setErr('Recording is not supported in this browser.')
      return
    }
    chunks.current = []
    r.ondataavailable = (ev) => {
      if (ev.data && ev.data.size) chunks.current.push(ev.data)
    }
    r.onstop = () => {
      clearInterval(timer.current)
      const type = baseMime(r.mimeType || mimeType || (isVideo ? 'video/webm' : 'audio/webm'))
      const blob = new Blob(chunks.current, { type })
      if (stream.current) stream.current.getTracks().forEach((t) => t.stop())
      if (!keep.current || !blob.size) {
        onCancel()
        return
      }
      onDone(new File([blob], 'recording.' + (EXT[type] || 'webm'), { type }))
    }
    r.start(1000)
    rec.current = r
    setSecs(0)
    setPhase('recording')
    timer.current = setInterval(() => setSecs((s) => s + 1), 1000)
  }

  function stop() {
    if (rec.current && rec.current.state !== 'inactive') rec.current.stop()
  }

  function cancel() {
    keep.current = false
    if (rec.current && rec.current.state !== 'inactive') rec.current.stop()
    else onCancel()
  }

  return (
    <div className="recorder">
      {isVideo && <video ref={preview} className="rec-preview" muted playsInline />}
      {err ? (
        <p className="mem-msg mono">{err}</p>
      ) : (
        <div className="rec-row">
          {phase === 'recording' && <span className="rec-dot" />}
          <span className="mono rec-time">
            {fmtTime(secs)} / {fmtTime(max)}
          </span>
          {phase === 'asking' && <span className="mono rec-time">Waiting for permission...</span>}
          {phase === 'ready' && (
            <button type="button" className="when-chip active" onClick={start}>
              Start recording
            </button>
          )}
          {phase === 'recording' && (
            <button type="button" className="when-chip active" onClick={stop}>
              Stop and keep
            </button>
          )}
        </div>
      )}
      <button type="button" className="when-chip" onClick={cancel}>
        Cancel
      </button>
    </div>
  )
}

/* ---------- The "Memories" section on the prediction step ---------- */
export function MemoryPicker({ items, setItems }) {
  const [msg, setMsg] = useState('')
  const [rec, setRec] = useState(null) // null | 'audio' | 'video'
  const photoRef = useRef(null)
  const videoRef = useRef(null)

  const total = items.reduce((n, i) => n + i.file.size, 0)

  function add(newItems) {
    setItems((prev) => [...prev, ...newItems])
  }

  function remove(it) {
    try {
      URL.revokeObjectURL(it.url)
    } catch (e) {
      /* ignore */
    }
    setItems((prev) => prev.filter((x) => x.id !== it.id))
  }

  async function addPhotos(e) {
    const files = Array.from(e.target.files || [])
    e.target.value = ''
    setMsg('')
    let room = LIMITS.photos - items.filter((i) => i.kind === 'photo').length
    let bytes = total
    const added = []
    for (const f of files) {
      if (room <= 0) {
        setMsg('Up to ' + LIMITS.photos + ' photos per capsule.')
        break
      }
      try {
        const small = await shrinkImage(f)
        if (bytes + small.size > LIMITS.totalMB * MB) {
          setMsg('That would make the capsule too big (' + LIMITS.totalMB + ' MB is the limit).')
          break
        }
        added.push(makeItem('photo', small))
        room -= 1
        bytes += small.size
      } catch (err) {
        setMsg('One of those photos could not be read. Try a JPG or PNG.')
      }
    }
    if (added.length) add(added)
  }

  async function addVideo(e) {
    const f = e.target.files && e.target.files[0]
    e.target.value = ''
    setMsg('')
    if (!f) return
    if (items.some((i) => i.kind === 'video')) {
      setMsg('One video per capsule. Remove the first one to add another.')
      return
    }
    const mime = baseMime(f.type)
    if (!mime.startsWith('video/') || !EXT[mime]) {
      setMsg('Please use an MP4, MOV or WebM video.')
      return
    }
    if (f.size > LIMITS.videoMB * MB) {
      setMsg(
        'That video is ' + sizeText(f.size) + '. The limit is ' + LIMITS.videoMB +
          ' MB. Try a shorter clip, or record one here.'
      )
      return
    }
    if (total + f.size > LIMITS.totalMB * MB) {
      setMsg('That would make the capsule too big (' + LIMITS.totalMB + ' MB is the limit).')
      return
    }
    const item = makeItem('video', f)
    const secs = await videoSeconds(item.url)
    if (secs && isFinite(secs) && secs > LIMITS.videoSec) {
      URL.revokeObjectURL(item.url)
      setMsg('Please keep the video under ' + LIMITS.videoSec + ' seconds.')
      return
    }
    add([item])
  }

  function openRecorder(kind) {
    setMsg('')
    if (kind === 'video' && items.some((i) => i.kind === 'video')) {
      setMsg('One video per capsule. Remove the first one to add another.')
      return
    }
    if (kind === 'audio' && items.filter((i) => i.kind === 'audio').length >= LIMITS.audios) {
      setMsg('Up to ' + LIMITS.audios + ' voice notes per capsule.')
      return
    }
    setRec(kind)
  }

  function onRecorded(kind, file) {
    setRec(null)
    const mime = baseMime(file.type)
    if (!EXT[mime]) {
      setMsg('Your browser recorded a format we cannot store. Try Chrome or Safari.')
      return
    }
    if (file.size > LIMITS.videoMB * MB || total + file.size > LIMITS.totalMB * MB) {
      setMsg('That recording is too big for this capsule.')
      return
    }
    add([makeItem(kind === 'video' ? 'video' : 'audio', file)])
  }

  return (
    <div className="memories">
      <div className="mem-head mono">Memories · optional</div>
      <p className="mem-sub">
        Seal photos, a video or a voice note with your prediction. Nobody can open them, you
        included, until the day your capsule returns.
      </p>

      <div className="mem-actions">
        <button type="button" className="mem-btn" onClick={() => photoRef.current && photoRef.current.click()}>
          + Photos
        </button>
        <button type="button" className="mem-btn" onClick={() => videoRef.current && videoRef.current.click()}>
          + Video
        </button>
        <button type="button" className="mem-btn" onClick={() => openRecorder('audio')}>
          Record a voice note
        </button>
        <button type="button" className="mem-btn" onClick={() => openRecorder('video')}>
          Record a video
        </button>
      </div>

      <input ref={photoRef} type="file" accept="image/*" multiple hidden onChange={addPhotos} />
      <input ref={videoRef} type="file" accept="video/*" hidden onChange={addVideo} />

      {msg && <p className="mem-msg mono">{msg}</p>}

      {rec && (
        <Recorder
          key={rec}
          kind={rec}
          onDone={(f) => onRecorded(rec, f)}
          onCancel={() => setRec(null)}
        />
      )}

      {items.length > 0 && (
        <>
          <div className="mem-list">
            {items.map((it) => (
              <div key={it.id} className={'mem-item ' + it.kind}>
                {it.kind === 'photo' && <img src={it.url} alt="" />}
                {it.kind === 'video' && <video src={it.url} controls preload="metadata" playsInline />}
                {it.kind === 'audio' && <audio src={it.url} controls />}
                <button type="button" className="mem-remove" aria-label="Remove" onClick={() => remove(it)}>
                  ✕
                </button>
              </div>
            ))}
          </div>
          <div className="mem-total mono">
            {memoryLine(items)} · {sizeText(total)}
          </div>
        </>
      )}
    </div>
  )
}

/* ---------- On the return date: the prediction and everything sealed with it ---------- */
export function CapsuleOpened({ token }) {
  const [state, setState] = useState({ status: 'loading' })

  useEffect(() => {
    let dead = false
    async function load() {
      const r = await supabase.rpc('capsule_reveal', { p_token: token })
      if (dead) return
      if (r.error || !r.data || r.data.status !== 'ok') {
        setState({ status: r.data && r.data.status === 'sealed' ? 'sealed' : 'error' })
        return
      }
      let media = []
      try {
        const list = await supabase.storage
          .from(BUCKET)
          .list(token, { limit: 50, sortBy: { column: 'name', order: 'asc' } })
        const files = (list.data || []).filter((f) => f.name && f.id)
        if (files.length) {
          const paths = files.map((f) => token + '/' + f.name)
          const signed = await supabase.storage.from(BUCKET).createSignedUrls(paths, 3600)
          media = (signed.data || [])
            .map((s) => {
              const f = files.find((x) => token + '/' + x.name === s.path)
              return { url: s.signedUrl, mime: baseMime(f && f.metadata && f.metadata.mimetype), name: f ? f.name : '' }
            })
            .filter((m) => m.url)
        }
      } catch (e) {
        /* the prediction still shows */
      }
      if (!dead) {
        setState({ status: 'ok', prediction: r.data.prediction, created: r.data.created_at, media })
      }
    }
    load()
    return () => {
      dead = true
    }
  }, [token])

  if (state.status === 'loading') {
    return <p className="q-sub">Opening your capsule...</p>
  }
  if (state.status === 'sealed') {
    return <p className="q-sub">This capsule is still sealed.</p>
  }
  if (state.status !== 'ok') {
    return <p className="q-sub">We could not open your capsule just now. Please try again in a moment.</p>
  }

  const photos = state.media.filter((m) => m.mime.startsWith('image/'))
  const videos = state.media.filter((m) => m.mime.startsWith('video/'))
  const audios = state.media.filter((m) => m.mime.startsWith('audio/'))
  const when = state.created
    ? new Date(state.created).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' })
    : ''

  return (
    <div className="opened">
      <div className="opened-label mono">You wrote{when ? ' on ' + when : ''}</div>
      <blockquote className="opened-quote">{state.prediction}</blockquote>

      {state.media.length > 0 && <div className="opened-label mono">Sealed with it</div>}

      {photos.length > 0 && (
        <div className="photo-grid">
          {photos.map((m) => (
            <a key={m.name} href={m.url} target="_blank" rel="noreferrer">
              <img src={m.url} alt="" loading="lazy" />
            </a>
          ))}
        </div>
      )}
      {videos.map((m) => (
        <video key={m.name} className="opened-video" src={m.url} controls playsInline preload="metadata" />
      ))}
      {audios.map((m) => (
        <audio key={m.name} className="opened-audio" src={m.url} controls />
      ))}
    </div>
  )
}