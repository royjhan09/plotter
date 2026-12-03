import { useState } from 'react'
import type { AssetKind } from '../../shared/assets'
import type { FinishGroup } from '../../shared/prototype'

/**
 * The finishing pass beside a prototype: what still gives it away as AI-made before it ships, by kind (buttons, panels
 * and pieces still drawn in code, empty pictures, words that read like help text, moments on built-in tunes). A click
 * on one goes to its screen and picks it; a group's action opens the asset library where it is fixed (its pictures, or
 * its sounds).
 */

const SHOWN = 6

export function FinishPanel({ groups, onClose, onPick, onAssets }: { groups: FinishGroup[]; onClose: () => void; onPick: (screen: string, id: string) => void; onAssets: (kind: AssetKind) => void }): React.JSX.Element {
  const [open, setOpen] = useState<string | null>(null)
  return (
    <aside className="assets finish" aria-label="Finish">
      <div className="assets-head">
        <b>Finish</b>
        <button className="icon-btn" title="Close" onClick={onClose}>
          <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
            <path d="M6 6l12 12M18 6 6 18" />
          </svg>
        </button>
      </div>
      <div className="assets-list finish-list">
        {groups.length === 0 && (
          <p className="finish-done">
            <i>✓</i> All finished
          </p>
        )}
        {groups.map((g) => {
          const all = open === g.id
          const count = g.id === 'sounds' ? (g.left ?? 0) : g.items.length
          return (
            <section key={g.id} className="finish-group">
              <h4>
                {g.label}
                <i>{count}</i>
                {g.id !== 'words' && (
                  <button className="btn small" onClick={() => onAssets(g.id === 'sounds' ? 'sound' : 'picture')} title={g.id === 'sounds' ? 'Match sounds from a pack' : 'Pick one below, then a picture from the library becomes its look'}>
                    {g.id === 'sounds' ? '✦ Match' : 'Pictures'}
                  </button>
                )}
              </h4>
              {(all ? g.items : g.items.slice(0, SHOWN)).map((it) => (
                <button key={`${it.screen}:${it.id}`} className="finish-item" title={`Go to it on ${it.screenName}`} onClick={() => onPick(it.screen, it.id)}>
                  <b>{it.label}</b>
                  <small>{it.screenName}</small>
                </button>
              ))}
              {g.items.length > SHOWN && (
                <button className="finish-more" onClick={() => setOpen(all ? null : g.id)}>
                  {all ? 'Fewer' : `${g.items.length - SHOWN} more`}
                </button>
              )}
            </section>
          )
        })}
      </div>
    </aside>
  )
}
