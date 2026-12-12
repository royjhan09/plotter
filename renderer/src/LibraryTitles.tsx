import { useEffect, useState } from 'react'
import { PIXEL } from '@private/renderer/pages'
import { KITS } from '@private/renderer/pages'
import { useFeatures } from './features'
import { LOOK, Tile, hueStyle, type Look } from './hue'
import type { Features } from '../../shared/api'

/**
 * The Library's pages (what you build with) as one Hub strip over the open page: the pages in three named groups (to
 * build with; how apps look and run; learned and proven), each group a soft grey track of chips (its kind's tile and
 * name, always shown), the open one raised in white, and the Inbox apart at the end with how many wait for a yes. On a
 * narrow page whole groups move to the next line, never a chip alone. Under it, the open page's tile and title, its
 * actions on the right of that row.
 */

export type LibraryPage = 'assets' | 'sprites' | 'refs' | 'kits' | 'brands' | 'perf' | 'parts' | 'studies' | 'effects' | 'inbox'

const PAGES: { id: LibraryPage; label: string; title: string; look: Look; on: (f: Features) => boolean }[] = [
  { id: 'assets', label: 'Assets', title: 'Art, sounds, music and voice to build with', look: LOOK.picture, on: () => true },
  { id: 'sprites', label: 'Sprites', title: 'Pixel art, drawn by hand and by Claude Code', look: LOOK.sprite, on: (f) => PIXEL && f.pixel },
  { id: 'refs', label: 'References', title: 'Clips, sounds and pages kept while researching', look: LOOK.refs, on: () => true },
  { id: 'kits', label: 'Design kits', title: 'Rules and pieces for every app', look: LOOK.kit, on: () => KITS },
  { id: 'brands', label: 'Brands', title: 'Each app’s colours, type and logo', look: LOOK.brand, on: () => KITS },
  { id: 'perf', label: 'Performance', title: 'How fast every app must be, and how', look: LOOK.performance, on: () => KITS },
  { id: 'parts', label: 'Parts', title: 'Starters and proven code for every new app', look: LOOK.part, on: () => KITS },
  { id: 'studies', label: 'Studies', title: 'How games, apps and sites are made, to build your own', look: LOOK.study, on: () => KITS },
  { id: 'effects', label: 'Effects', title: 'What a moment should make the player feel, and ways games do it', look: LOOK.effect, on: () => KITS },
  { id: 'inbox', label: 'Inbox', title: 'What waits for your yes before it joins a library', look: LOOK.inbox, on: () => KITS }
]

/** How many items wait in the Inbox for a yes, kept current while a Library page is open. */
function useWaiting(on: boolean): number {
  const [n, setN] = useState(0)
  useEffect(() => {
    const lab = on ? window.plotter.lab : undefined
    if (!lab) return
    const load = (): void => void lab.get().then((s) => setN(s.ideas.filter((i) => i.becomes && (i.status === 'new' || i.status === 'failed')).length), () => setN(0))
    load()
    return lab.onChanged(load)
  }, [on])
  return n
}

/** The pages by what they are for; the Inbox stands apart. */
const GROUPS: { label: string; pages: LibraryPage[] }[] = [
  { label: 'To build with', pages: ['assets', 'sprites', 'refs'] },
  { label: 'How apps look and run', pages: ['kits', 'brands', 'perf'] },
  { label: 'Learned and proven', pages: ['parts', 'studies', 'effects'] },
  { label: '', pages: ['inbox'] }
]

export function LibraryTitles({ on, onGo }: { on: LibraryPage; onGo: (page: LibraryPage) => void }): React.JSX.Element {
  const f = useFeatures()
  const pages = PAGES.filter((p) => p.on(f))
  const open = pages.find((p) => p.id === on) ?? PAGES[0]!
  const waiting = useWaiting(KITS)
  return (
    <>
      <nav className="lib-strip" role="tablist" aria-label="Library">
        {GROUPS.map((g) => {
          const shown = g.pages.map((id) => pages.find((p) => p.id === id)).filter((p) => !!p)
          return (
            shown.length > 0 && (
              <div key={g.pages[0]} className="lib-group" role="group" aria-label={g.label || undefined}>
                <span className="lib-group-label" aria-hidden={!g.label}>
                  {g.label}
                </span>
                <span className="lib-track">
                  {shown.map((p) => (
                    <button key={p.id} role="tab" aria-selected={on === p.id} className={`lib-chip${on === p.id ? ' on' : ''}`} style={hueStyle(p.look.hue)} aria-label={p.label} title={p.title} onClick={() => on !== p.id && onGo(p.id)}>
                      <Tile look={p.look} size="xs" />
                      {p.label}
                      {p.id === 'inbox' && waiting > 0 && <span className="lib-chip-n">{waiting}</span>}
                    </button>
                  ))}
                </span>
              </div>
            )
          )
        })}
      </nav>
      <h1 className="lib-title">
        <Tile look={open.look} size="sm" />
        {open.label}
      </h1>
    </>
  )
}
