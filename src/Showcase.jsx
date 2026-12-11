import './showcase.css'
import './cards.css'

// The three ways to seal a capsule. Each opens its own flow. A note or prediction is always optional.

function VideoArt() {
  return (
    <div className="kind-art art-video">
      <video src="/warp.mp4" autoPlay muted loop playsInline preload="metadata" />
      <span className="vf-corner tl" />
      <span className="vf-corner tr" />
      <span className="vf-corner bl" />
      <span className="vf-corner br" />
      <div className="vf-rec mono"><i />REC</div>
      <div className="vf-time mono">00:08</div>
      <div className="vf-play">▶</div>
    </div>
  )
}

function PhotoArt() {
  return (
    <div className="kind-art art-photo">
      <div className="polaroid p3"><img src="/card-sand.jpg" alt="" /></div>
      <div className="polaroid p2"><img src="/card-clock.jpg" alt="" /></div>
      <div className="polaroid p1">
        <img src="/card-memories.jpg" alt="" />
        <span className="mono">remember this</span>
      </div>
    </div>
  )
}

function VoiceArt() {
  return (
    <div className="kind-art art-voice">
      <span className="ring r1" />
      <span className="ring r2" />
      <svg className="mic" viewBox="0 0 120 160" aria-hidden="true">
        <defs>
          <linearGradient id="micg" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#e7ecff" />
            <stop offset="1" stopColor="#8f7cff" />
          </linearGradient>
        </defs>
        <rect x="40" y="8" width="40" height="70" rx="20" fill="url(#micg)" />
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
      <div className="wave">
        {Array.from({ length: 21 }).map((_, i) => (
          <i key={i} style={{ animationDelay: i * 0.09 + 's' }} />
        ))}
      </div>
      <div className="vc-time mono">0:42</div>
    </div>
  )
}

function Card({ kind, wrapClass, tilt, float, art, title, left, right, onPick }) {
  return (
    <div className={wrapClass}>
      <a
        href="#seal"
        className="kcard"
        style={{ '--r': tilt, '--f': float }}
        onClick={(e) => onPick(kind, e)}
      >
        <div className="k-art">{art}</div>
        <div className="k-body">
          <div className="k-title">{title}</div>
          <div className="k-meta mono"><span>{left}</span><span>{right}</span></div>
          <div className="kind-note mono"><b>+</b>note or prediction · optional</div>
        </div>
      </a>
    </div>
  )
}

export default function Showcase({ onPick }) {
  return (
    <div className="kprints">
      <Card
        kind="video"
        wrapClass="kwrap"
        tilt="-3deg"
        float="0s"
        art={<VideoArt />}
        title="Seal a video"
        left="● Record or upload"
        right="up to 90 s"
        onPick={onPick}
      />
      <Card
        kind="photo"
        wrapClass="kwrap mid"
        tilt="1.5deg"
        float="-2.5s"
        art={<PhotoArt />}
        title="Seal your photos"
        left="● Up to 6 photos"
        right="opens on the day"
        onPick={onPick}
      />
      <Card
        kind="voice"
        wrapClass="kwrap"
        tilt="3deg"
        float="-5s"
        art={<VoiceArt />}
        title="Seal a voice note"
        left="● Record your voice"
        right="up to 3 min"
        onPick={onPick}
      />
    </div>
  )
}