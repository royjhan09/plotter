import { PIXEL } from '@private/renderer/pages'
import { KITS } from '@private/renderer/pages'
import { useFeatures } from './features'
import type { Features } from '../../shared/api'

/**
 * The Library's pages share one title row (what you build with): Assets, Sprites, References, Design kits, Brands, Performance, Parts, Studies, Effects and Inbox,
 * at the page-title size, the open one in ink and the others grey; a click opens that page in place.
 */

export type LibraryPage = 'assets' | 'sprites' | 'refs' | 'kits' | 'brands' | 'perf' | 'parts' | 'studies' | 'effects' | 'inbox'

const PAGES: { id: LibraryPage; label: string; title: string; on: (f: Features) => boolean }[] = [
  { id: 'assets', label: 'Assets', title: 'Art, sounds, music and voice to build with', on: () => true },
  { id: 'sprites', label: 'Sprites', title: 'Pixel art, drawn by hand and by Claude Code', on: (f) => PIXEL && f.pixel },
  { id: 'refs', label: 'References', title: 'Clips, sounds and pages kept while researching', on: () => true },
  { id: 'kits', label: 'Design kits', title: 'Rules and pieces for every app', on: () => KITS },
  { id: 'brands', label: 'Brands', title: 'Each app’s colours, type and logo', on: () => KITS },
  { id: 'perf', label: 'Performance', title: 'How fast every app must be, and how', on: () => KITS },
  { id: 'parts', label: 'Parts', title: 'Starters and proven code for every new app', on: () => KITS },
  { id: 'studies', label: 'Studies', title: 'How games, apps and sites are made, to build your own', on: () => KITS },
  { id: 'effects', label: 'Effects', title: 'What a moment should make the player feel, and ways games do it', on: () => KITS },
  { id: 'inbox', label: 'Inbox', title: 'What waits for your yes before it joins a library', on: () => KITS }
]

export function LibraryTitles({ on, onGo }: { on: LibraryPage; onGo: (page: LibraryPage) => void }): React.JSX.Element {
  const f = useFeatures()
  return (
    <div className="kits-views library-titles" role="tablist" aria-label="Library">
      {PAGES.filter((p) => p.on(f)).map((p) => (
        <button key={p.id} role="tab" aria-selected={on === p.id} className={on === p.id ? 'on' : ''} title={p.title} onClick={() => on !== p.id && onGo(p.id)}>
          {p.label}
        </button>
      ))}
    </div>
  )
}
