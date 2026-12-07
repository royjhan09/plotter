import { useEffect, useMemo, useState } from 'react'
import { LibraryTitles, type LibraryPage } from './LibraryTitles'
import { RefGrid } from './Research'
import type { Reference } from '../../shared/research'
import './assetLibrary.css'

const api = window.plotter

/**
 * Every reference kept by a research, in one place of the Library hub: the same cards as on a research board (they play
 * their moment only when clicked), chips by what they are kept for, and a search over their words and sources.
 */
export function ReferencesPage({ onLibrary }: { onLibrary: (page: LibraryPage) => void }): React.JSX.Element {
  const [all, setAll] = useState<{ ref: Reference; research: string }[] | null>(null)
  const [query, setQuery] = useState('')
  useEffect(() => {
    const load = (): void => void api.research.refs().then(setAll, () => setAll([]))
    load()
    return api.research.onChanged(load)
  }, [])
  const q = query.trim().toLowerCase()
  const shown = useMemo(() => (all ?? []).filter((x) => !q || [x.ref.title, x.ref.shows, x.ref.why, x.ref.site, x.ref.from, x.research, ...x.ref.tags].some((w) => w?.toLowerCase().includes(q))), [all, q])
  const from = useMemo(() => new Map(shown.map((x) => [x.ref, x.research])), [shown])
  return (
    <div className="market-page refs-page">
      <div className="market-inner">
        <div className="ap-head">
          <LibraryTitles on="refs" onGo={onLibrary} />
          <span className="ap-tools">
            <input className="assets-search" type="search" value={query} placeholder="Search: chime, popup, cats…" aria-label="Search the references" onChange={(e) => setQuery(e.target.value)} />
          </span>
        </div>
        {all && !all.length ? (
          <p className="research-none">No references yet</p>
        ) : (
          <RefGrid refs={shown.map((x) => x.ref)} from={(r) => from.get(r)} />
        )}
      </div>
    </div>
  )
}
