import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'

type Clip = { src: string; start: number; end?: number | undefined; title: string }

/** A command to the YouTube player in the frame, through its own messages (no script of YouTube's is loaded here). */
function tell(frame: HTMLIFrameElement | null, func: string, args: unknown[] = []): void {
  frame?.contentWindow?.postMessage(JSON.stringify({ event: 'command', func, args, id: 1, channel: 'widget' }), '*')
}

/**
 * One moment of a video, looped: YouTube's player bare (none of its controls, a cover over it so its own hover bar
 * never shows), with the card's controls under it: play or pause, a timeline of just the moment (a click seeks in it),
 * sound and, in a card, a button that opens it big. The loop and the timeline follow the player's own reports.
 */
function Player({ clip, big, onBig }: { clip: Clip; big?: boolean; onBig?: () => void }): React.JSX.Element {
  const frame = useRef<HTMLIFrameElement>(null)
  const [t, setT] = useState(clip.start)
  const [playing, setPlaying] = useState(true)
  const [muted, setMuted] = useState(false)
  const end = clip.end && clip.end > clip.start ? clip.end : undefined
  useEffect(() => {
    let heard = false
    // the player starts reporting once it is told someone listens; asked again until it answers (a few seconds at most)
    let tries = 0
    const ask = window.setInterval(() => {
      if (heard || ++tries > 40) return window.clearInterval(ask)
      frame.current?.contentWindow?.postMessage(JSON.stringify({ event: 'listening', id: 1, channel: 'widget' }), '*')
    }, 250)
    const on = (e: MessageEvent): void => {
      if (e.source !== frame.current?.contentWindow || typeof e.data !== 'string') return
      let m: { event?: string; info?: { currentTime?: number; playerState?: number } | null }
      try {
        m = JSON.parse(e.data) as typeof m
      } catch {
        return
      }
      if (!heard) {
        heard = true
        window.clearInterval(ask)
      }
      const info = m.info
      if (!info) return
      if (typeof info.playerState === 'number') {
        // ended (at the moment's end): round again
        if (info.playerState === 0) {
          tell(frame.current, 'seekTo', [clip.start, true])
          tell(frame.current, 'playVideo')
        } else setPlaying(info.playerState === 1 || info.playerState === 3)
      }
      if (typeof info.currentTime === 'number') {
        setT(info.currentTime)
        if (end && info.currentTime >= end - 0.1) tell(frame.current, 'seekTo', [clip.start, true])
      }
    }
    window.addEventListener('message', on)
    return () => {
      window.clearInterval(ask)
      window.removeEventListener('message', on)
    }
  }, [clip.start, end])
  const span = end ? end - clip.start : 0
  const done = span ? Math.min(1, Math.max(0, (t - clip.start) / span)) : 0
  // round again: the bar jumps back to the start rather than sliding back across
  const last = useRef(0)
  const back = done < last.current
  last.current = done
  const toggle = (): void => tell(frame.current, playing ? 'pauseVideo' : 'playVideo')
  return (
    <div className={`clip ${big ? 'big' : ''}`}>
      <div className="clip-screen">
        <iframe ref={frame} src={clip.src} title={clip.title} allow="autoplay; encrypted-media" referrerPolicy="strict-origin-when-cross-origin" />
        <button className="clip-cover" aria-label={playing ? 'Pause' : 'Play'} onClick={toggle} />
      </div>
      <div className="clip-bar">
        <button className="clip-btn" title={playing ? 'Pause' : 'Play'} onClick={toggle}>
          <svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true">
            {playing ? <path d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z" fill="currentColor" /> : <path d="M8 5.5v13l10.5-6.5z" fill="currentColor" />}
          </svg>
        </button>
        {span > 0 ? (
          <button
            className="clip-line"
            title="Seek in the moment"
            onClick={(e) => {
              const r = e.currentTarget.getBoundingClientRect()
              tell(frame.current, 'seekTo', [clip.start + ((e.clientX - r.left) / r.width) * span, true])
            }}
          >
            <i style={{ transform: `scaleX(${done})`, ...(back ? { transition: 'none' } : {}) }} />
          </button>
        ) : (
          <span className="clip-line-none" />
        )}
        <button className="clip-btn" title={muted ? 'Sound on' : 'Sound off'} onClick={() => (tell(frame.current, muted ? 'unMute' : 'mute'), setMuted(!muted))}>
          <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" />
            {muted ? <path d="m16 9.5 5 5M21 9.5l-5 5" /> : <path d="M16 9a4.5 4.5 0 0 1 0 6M18.5 6.5a8 8 0 0 1 0 11" />}
          </svg>
        </button>
        {onBig && (
          <button className="clip-btn" title="Bigger" onClick={onBig}>
            <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M14 4h6v6M10 20H4v-6M20 4l-6.5 6.5M4 20l6.5-6.5" />
            </svg>
          </button>
        )}
      </div>
    </div>
  )
}

/**
 * A moment of a video played in its card, and opened big over everything: it grows out of the card and shrinks back
 * into it (Esc, a click beside it or its ×).
 */
export function ClipPlayer(clip: Clip): React.JSX.Element {
  const box = useRef<HTMLDivElement>(null)
  const [big, setBig] = useState(false)
  return (
    <div ref={box} className="clip-home">
      {!big && <Player clip={clip} onBig={() => setBig(true)} />}
      {big && <BigClip clip={clip} from={box.current?.getBoundingClientRect() ?? null} onClose={() => setBig(false)} />}
    </div>
  )
}

function BigClip({ clip, from, onClose }: { clip: Clip; from: DOMRect | null; onClose: () => void }): React.JSX.Element {
  const card = useRef<HTMLDivElement>(null)
  const closing = useRef(false)
  // from the card to its place, and back on closing
  const grow = (back: boolean): Animation | null => {
    const el = card.current
    if (!el || !from || matchMedia('(prefers-reduced-motion: reduce)').matches) return null
    const to = el.getBoundingClientRect()
    const fromT = `translate(${from.left + from.width / 2 - (to.left + to.width / 2)}px, ${from.top + from.height / 2 - (to.top + to.height / 2)}px) scale(${from.width / to.width})`
    const frames = [{ transform: fromT, opacity: 0.6 }, { transform: 'none', opacity: 1 }]
    return el.animate(back ? frames.reverse() : frames, { duration: 220, easing: 'cubic-bezier(0.2, 0.8, 0.3, 1)' })
  }
  useLayoutEffect(() => void grow(false), [])
  const close = (): void => {
    if (closing.current) return
    closing.current = true
    const a = grow(true)
    if (a) a.onfinish = onClose
    else onClose()
  }
  useEffect(() => {
    const esc = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        close()
      }
    }
    window.addEventListener('keydown', esc, true)
    return () => window.removeEventListener('keydown', esc, true)
  })
  return createPortal(
    <div className="clip-dim" onClick={close}>
      <div ref={card} className="clip-big" onClick={(e) => e.stopPropagation()}>
        <div className="clip-big-head">
          <b>{clip.title}</b>
          <button className="icon-btn" title="Close" aria-label="Close" onClick={close}>
            ×
          </button>
        </div>
        <Player clip={clip} big />
      </div>
    </div>,
    document.body
  )
}
