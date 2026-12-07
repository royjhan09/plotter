import { useEffect, useRef, useState } from 'react'
import { renderUi } from './visuals'
import type { Sample } from '../../shared/api'

/**
 * The chat's playable sample in the Build panel's Prototype step: its name, Restart and full screen in the head, and
 * the page filling the rest in the same sandboxed frame a ```ui block uses (no network, no same-origin).
 */
export function SamplePanel({ sample, full, onFull }: { sample: Sample; full: boolean; onFull: (on: boolean) => void }): React.JSX.Element {
  const box = useRef<HTMLDivElement>(null)
  // Restart draws it again from the start
  const [run, setRun] = useState(0)
  useEffect(() => {
    const el = box.current
    if (!el) return
    el.innerHTML = ''
    return renderUi(el, sample.html, true)
  }, [sample.html, sample.updatedAt, run])
  return (
    <div className="sample">
      <div className="proto-head">
        <span className="sample-title" title={sample.title}>
          {sample.title}
        </span>
        <span className="proto-tools">
          <button className="icon-btn" title="Restart" onClick={() => setRun((n) => n + 1)}>
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M4 12a8 8 0 1 0 2.4-5.7L4 8.6" />
              <path d="M4 4v4.6h4.6" />
            </svg>
          </button>
          <button className="icon-btn" title={full ? 'Leave full screen' : 'Full screen'} onClick={() => onFull(!full)}>
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              {full ? <path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5" /> : <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />}
            </svg>
          </button>
        </span>
      </div>
      <div className="sample-body" ref={box} />
    </div>
  )
}
