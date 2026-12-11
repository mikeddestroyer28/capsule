import { useEffect, useRef, useState } from 'react'
import './music.css'

// The sounds. Each genre is a list of YouTube video ids (the part after v= or youtu.be/).
// `start` = seconds into the song to begin from. Songs are played in a shuffled order.
const GENRES = [
  {
    key: 'ncs',
    label: 'NCS',
    tracks: [{ id: 'WfvzuniZTRA' }, { id: 'x_OwcYTNbHs' }, { id: 'Xw97UhSHuUk' }, { id: '1WP_YLn1D1c' }],
  },
  { key: 'lofi', label: 'Lo-fi & Chill', tracks: [{ id: 'K5Cuz3apNsg' }, { id: '-t9BKhBSnCk' }] },
  { key: 'amapiano', label: 'Amapiano', tracks: [{ id: 'KRjlX-eDZaI' }, { id: 'FavE84Mmc7s' }] },
  {
    key: 'afrobeats',
    label: 'Afrobeats',
    tracks: [{ id: '9o-3f5SXoQc' }, { id: 'Mpir6z9nO4E' }, { id: 'HQVRDycNNRE' }],
  },
  {
    key: 'hiphop',
    label: 'Hip-hop',
    tracks: [{ id: 'NHPpA73JkuQ' }, { id: 'm9OxgQ_dmAc' }, { id: '-ZHKfbjpzBU' }],
  },
  {
    key: 'rnb',
    label: 'R&B & Soul',
    tracks: [{ id: 'qZIBXrPCM-o' }, { id: 'o1gBU5E1bhE' }, { id: '4TYv2PhG89A' }],
  },
  {
    key: 'indie',
    label: 'Indie',
    tracks: [
      { id: 'Kv4eP2dADbs' },
      { id: 'p2u8sJgkMP4' },
      { id: 'vHBdnkPIyvk' },
      { id: 'nwRrIx3pX3w' },
      { id: 'fgv_ftMcyfA' },
    ],
  },
  {
    key: 'nightcore',
    label: 'Nightcore',
    tracks: [{ id: 'yTUqGK6rfIw' }, { id: 'OauzelGonuo' }, { id: 'fL_T14la6is' }, { id: 'pcLZdYEAAzM' }],
  },
  {
    key: 'cinematic',
    label: 'Cinematic & Ambient',
    tracks: [{ id: 'c56t7upa8Bk', start: 60 }, { id: 'Z3hciSBDA1w' }, { id: '2AubY07ZqQY' }],
  },
]

function lsGet(k) {
  try {
    return localStorage.getItem(k) || ''
  } catch (e) {
    return ''
  }
}
function lsSet(k, v) {
  try {
    localStorage.setItem(k, v)
  } catch (e) {
    /* ignore */
  }
}

function shuffle(list) {
  const a = list.slice()
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    const t = a[i]
    a[i] = a[j]
    a[j] = t
  }
  return a
}

// Tell Javas (the orb) the music started
function emit(type, data) {
  try {
    window.dispatchEvent(new CustomEvent('javas:event', { detail: { type, ...(data || {}) } }))
  } catch (e) {
    /* ignore */
  }
}

function loadYouTubeAPI() {
  return new Promise((resolve) => {
    if (window.YT && window.YT.Player) {
      resolve(window.YT)
      return
    }
    const prev = window.onYouTubeIframeAPIReady
    window.onYouTubeIframeAPIReady = () => {
      if (prev) prev()
      resolve(window.YT)
    }
    if (!document.querySelector('script[src*="youtube.com/iframe_api"]')) {
      const s = document.createElement('script')
      s.src = 'https://www.youtube.com/iframe_api'
      document.head.appendChild(s)
    }
  })
}

// Developer tool: open the browser console (F12) and type  checkMusic()
// It asks YouTube whether each song can be played inside a website.
async function checkMusic() {
  const rows = []
  for (const g of GENRES) {
    for (const t of g.tracks) {
      const row = { genre: g.label, id: t.id, status: '', title: '', channel: '' }
      try {
        const url = 'https://www.youtube.com/watch?v=' + t.id
        const r = await fetch('https://www.youtube.com/oembed?format=json&url=' + encodeURIComponent(url))
        if (r.ok) {
          const j = await r.json()
          row.status = 'OK'
          row.title = j.title
          row.channel = j.author_name
        } else {
          row.status = r.status === 401 ? 'EMBEDDING OFF' : r.status === 404 ? 'NOT FOUND OR PRIVATE' : 'HTTP ' + r.status
        }
      } catch (e) {
        row.status = 'could not check'
      }
      rows.push(row)
    }
  }
  console.table(rows)
  return rows
}

// The player stays mounted on every page, so the music carries on when the visitor moves around.
// `show` = false hides the button on the home page until something is playing.
export default function MusicPlayer({ show }) {
  const [open, setOpen] = useState(false)
  const [playing, setPlaying] = useState(false)
  const [started, setStarted] = useState(false)
  const [genre, setGenre] = useState(() => {
    const k = lsGet('musicGenre')
    return GENRES.some((g) => g.key === k) ? k : ''
  })
  const [showGenres, setShowGenres] = useState(() => !lsGet('musicGenre'))
  const [meta, setMeta] = useState({ title: '', author: '' })
  const [note, setNote] = useState('')
  const wrap = useRef(null)
  const player = useRef(null)
  const booting = useRef(null)
  const queue = useRef({ key: '', order: [], pos: 0, fails: 0 })

  useEffect(() => {
    window.checkMusic = checkMusic
    return () => {
      try {
        if (player.current) player.current.destroy()
      } catch (e) {
        /* ignore */
      }
    }
  }, [])

  function ensurePlayer() {
    if (player.current) return Promise.resolve(player.current)
    if (booting.current) return booting.current
    booting.current = (async () => {
      const YT = await loadYouTubeAPI()
      return new Promise((resolve) => {
        const el = document.createElement('div')
        wrap.current.appendChild(el)
        const p = new YT.Player(el, {
          width: 356,
          height: 200,
          playerVars: { playsinline: 1, rel: 0, modestbranding: 1 },
          events: {
            onReady: () => {
              player.current = p
              resolve(p)
            },
            onStateChange: (e) => {
              if (e.data === 1) {
                setPlaying(true)
                setNote('')
                queue.current.fails = 0
                try {
                  const d = p.getVideoData()
                  setMeta({ title: d.title || '', author: d.author || '' })
                } catch (err) {
                  /* ignore */
                }
                emit('music', { playing: true })
              } else if (e.data === 2) {
                setPlaying(false)
              } else if (e.data === 0) {
                advance(false)
              }
            },
            onError: () => advance(true),
          },
        })
      })
    })()
    return booting.current
  }

  function playCurrent() {
    const p = player.current
    const q = queue.current
    const g = GENRES.find((x) => x.key === q.key)
    if (!p || !g || !q.order.length) return
    const t = g.tracks[q.order[q.pos % q.order.length]]
    try {
      p.setVolume(70)
      p.loadVideoById({ videoId: t.id, startSeconds: t.start || 0 })
    } catch (e) {
      setNote('The player could not load. Check your connection.')
    }
  }

  // next song; if the last one would not play, skip it (and give up if none in the genre will play)
  function advance(isError) {
    const q = queue.current
    if (!q.key) return
    if (isError) {
      q.fails += 1
      if (q.fails >= q.order.length) {
        setNote('None of these songs would play here. Try another genre.')
        setPlaying(false)
        return
      }
      setNote('Skipped a song that would not play.')
    } else {
      q.fails = 0
    }
    q.pos = (q.pos + 1) % q.order.length
    playCurrent()
  }

  async function startGenre(key) {
    const g = GENRES.find((x) => x.key === key)
    if (!g) return
    setGenre(key)
    lsSet('musicGenre', key)
    setNote('')
    setMeta({ title: '', author: '' })
    setStarted(true)
    setShowGenres(false) // tuck the genres away so the player stays clean
    queue.current = { key, order: shuffle(g.tracks.map((_, i) => i)), pos: 0, fails: 0 }
    try {
      await ensurePlayer()
      playCurrent()
    } catch (e) {
      setNote('The player could not load. Check your connection.')
    }
  }

  function toggle() {
    if (open) {
      try {
        if (player.current) player.current.pauseVideo()
      } catch (e) {
        /* ignore */
      }
      setOpen(false)
      return
    }
    setOpen(true)
    // the genre from last time starts straight away; otherwise we ask
    if (!queue.current.key && genre) {
      startGenre(genre)
      return
    }
    try {
      if (player.current && queue.current.key) player.current.playVideo()
    } catch (e) {
      /* ignore */
    }
  }

  const hidden = !show && !open
  const current = GENRES.find((x) => x.key === genre)
  const chipsVisible = !started || showGenres

  return (
    <div className={open ? 'music open' : 'music'} style={hidden ? { display: 'none' } : undefined}>
      <div className="music-panel">
        {chipsVisible && (
          <>
            <p className="genre-ask mono">{started ? 'Change the mood' : 'What are we listening to?'}</p>
            <div className="genre-row">
              {GENRES.map((g) => (
                <button
                  key={g.key}
                  type="button"
                  className={genre === g.key && started ? 'genre-chip on' : 'genre-chip'}
                  onClick={() => startGenre(g.key)}
                >
                  {g.label}
                </button>
              ))}
            </div>
          </>
        )}

        <div className="yt-wrap" ref={wrap} style={{ display: started ? 'block' : 'none' }} />

        {started && (
          <div className="music-credit mono">
            <span>♪ {meta.title ? meta.title + (meta.author ? ' · ' + meta.author : '') : 'Loading...'}</span>
            <div className="music-actions">
              <button
                type="button"
                className={showGenres ? 'music-skip on' : 'music-skip'}
                onClick={() => setShowGenres((v) => !v)}
              >
                Genre
              </button>
              <button type="button" className="music-skip" onClick={() => advance(false)}>
                Next
              </button>
            </div>
          </div>
        )}

        {started && current && current.key === 'ncs' && (
          <div className="music-note">
            Music provided by NoCopyrightSounds ·{' '}
            <a href="https://ncs.io" target="_blank" rel="noreferrer">ncs.io</a>
          </div>
        )}

        {note && <div className="music-fail">{note}</div>}
      </div>
      <button type="button" className="music-btn" onClick={toggle}>
        <span className={playing ? 'eq on' : 'eq'}><i /><i /><i /><i /></span>
        <span>{open ? 'Pause & close' : 'Play music'}</span>
      </button>
    </div>
  )
}