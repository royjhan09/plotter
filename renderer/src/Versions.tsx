import { useEffect, useRef, useState } from 'react'

/**
 * Saved versions of a thing made in a panel (a prototype, a flow): the Save button and the menu of every version.
 * Each panel keeps its work as it goes; Save keeps it as a numbered version to come back to.
 */

export interface VersionEntry {
  n: number
  at: number
  name: string
}
export interface VersionList<V extends VersionEntry> {
  list: V[]
  head: { n: number; sum: string } | null
}

/** When a version was saved, in a few words. */
function savedWhen(at: number): string {
  const s = (Date.now() - at) / 1000
  if (s < 60) return 'just now'
  if (s < 3600) return `${Math.floor(s / 60)} min ago`
  const d = new Date(at)
  const time = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
  return new Date().toDateString() === d.toDateString() ? time : `${d.toLocaleDateString([], { day: 'numeric', month: 'short' })} ${time}`
}

/** Save: solid while something changed since the last version, a quiet Saved with a tick when nothing has (same size). */
export function SaveButton({ unsaved, busy, onSave }: { unsaved: boolean; busy: boolean; onSave: () => void }): React.JSX.Element {
  return (
    <button className={`proto-save ${unsaved ? '' : 'saved'}`} disabled={!unsaved || busy} title={unsaved ? 'Save as a version to come back to (Ctrl+S)' : 'No changes since the last save'} onClick={onSave}>
      {unsaved ? (
        'Save'
      ) : (
        <>
          <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5" /></svg>
          Saved
        </>
      )}
    </button>
  )
}

/** The clock button that opens the versions menu, with the menu under it. */
export function VersionsButton<V extends VersionEntry>({ versions, unsaved, detail, onBack, onRename }: { versions: VersionList<V> | null; unsaved: boolean; detail: (v: V) => string; onBack: (n: number, name: string) => void; onRename: (n: number, name: string) => void }): React.JSX.Element {
  const [open, setOpen] = useState(false)
  return (
    <span className="proto-look-wrap">
      <button className="icon-btn" title="Saved versions" aria-expanded={open} onClick={() => setOpen(!open)}>
        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round"><path d="M3.5 12a8.5 8.5 0 1 0 2.5-6" /><path d="M3.5 4v4h4" /><path d="M12 7.5V12l3 2" /></svg>
      </button>
      {open && versions && <VersionsMenu versions={versions} unsaved={unsaved} detail={detail} onBack={(n, name) => (setOpen(false), onBack(n, name))} onRename={onRename} onClose={() => setOpen(false)} />}
    </span>
  )
}

/**
 * The saved versions, newest first: each with its name (double-click to rename), when and how big; the one on screen
 * is marked Now (or Changed since, once it has been edited), and any other can be brought back. Going back keeps
 * every version, and saves unsaved changes as one first.
 */
function VersionsMenu<V extends VersionEntry>({ versions, unsaved, detail, onBack, onRename, onClose }: { versions: VersionList<V>; unsaved: boolean; detail: (v: V) => string; onBack: (n: number, name: string) => void; onRename: (n: number, name: string) => void; onClose: () => void }): React.JSX.Element {
  const ref = useRef<HTMLDivElement>(null)
  const [naming, setNaming] = useState<number | null>(null)
  const close = useRef(onClose)
  close.current = onClose
  useEffect(() => {
    const away = (e: PointerEvent): void => {
      if (!ref.current?.parentElement?.contains(e.target as Node)) close.current()
    }
    const esc = (e: KeyboardEvent): void => void (e.key === 'Escape' && close.current())
    document.addEventListener('pointerdown', away)
    window.addEventListener('keydown', esc)
    return () => (document.removeEventListener('pointerdown', away), window.removeEventListener('keydown', esc))
  }, [])
  const list = [...versions.list].reverse()
  return (
    <div ref={ref} className="pop proto-versions" role="menu">
      <div className="proto-versions-head">Saved versions</div>
      {!list.length && <div className="proto-versions-none">None yet</div>}
      {list.map((v) => {
        const here = versions.head?.n === v.n
        return (
          <div key={v.n} className={`proto-version ${here ? 'here' : ''}`}>
            <span className="proto-version-n">{v.n}</span>
            <span className="proto-version-text">
              {naming === v.n ? (
                <input autoFocus defaultValue={v.name} aria-label="Version name" onBlur={(e) => (e.target.value.trim() && e.target.value !== v.name && onRename(v.n, e.target.value), setNaming(null))} onKeyDown={(e) => (e.key === 'Enter' || e.key === 'Escape') && (e.stopPropagation(), (e.target as HTMLInputElement).blur())} />
              ) : (
                <b title="Double-click to rename" onDoubleClick={() => setNaming(v.n)}>
                  {v.name}
                </b>
              )}
              <small>
                {savedWhen(v.at)} · {detail(v)}
              </small>
            </span>
            {here && !unsaved ? (
              <span className="proto-version-tag">Now</span>
            ) : (
              <span className="proto-version-acts">
                {here && <span className="proto-version-tag muted" title="What is on screen started from this version and has changed since">Changed</span>}
                <button className="proto-version-back" title={unsaved ? 'Go back to this version (unsaved changes are saved as a version first)' : 'Go back to this version'} onClick={() => onBack(v.n, v.name)}>
                  Go back
                </button>
              </span>
            )}
          </div>
        )
      })}
    </div>
  )
}
