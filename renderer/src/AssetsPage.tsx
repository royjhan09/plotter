import { useEffect, useMemo, useRef, useState } from 'react'
import { ASSET_KINDS, type Asset, type AssetKind } from '../../shared/assets'
import { crisp } from './protoShape'
import { AssetTile, clean, useAiFind, useAssetImport, useAssetMake } from './AssetLibrary'
import { ASSET_LOOK, HueTab, hueStyle } from './hue'
import { playAsset } from './sfx'
import './assetLibrary.css'
import { LibraryTitles, type LibraryPage } from './LibraryTitles'

/**
 * The asset library as a page: everything to build with, by kind (tabs with counts) and by area, searched as on a
 * prototype (with Find with AI when plain search finds little, and Draw or Make for what it lacks, as drafts above the
 * grid to keep). A picked asset opens its card beside the grid: its look (pixel art scaled up crisp),
 * what it is called and how it is sorted, its licence, where it came from, and Remove. Files and folders dropped
 * anywhere on the page join the library, a pack's licence recorded with them.
 */

const api = window.plotter
type Show = 'all' | Asset['source'] | 'unlicensed'
const SHOWS: { id: Show; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'built-in', label: 'Built-in' },
  { id: 'ai', label: 'Made by AI' },
  { id: 'imported', label: 'Brought in' },
  { id: 'unlicensed', label: 'No licence' }
]
const SOURCE_NAME: Record<Asset['source'], string> = { 'built-in': 'Comes with Plotter', ai: 'Made by AI', imported: 'Brought in' }
/** Pieces are drawn in Plotter's own colours here (beside a prototype, in its). */
const unlicensed = (a: Asset): boolean => a.source === 'imported' && !a.license?.trim()

export function AssetsPage({ start, toast, onLibrary }: { start: AssetKind | null; toast: (m: string) => void; onLibrary: (page: LibraryPage) => void }): React.JSX.Element {
  const [kind, setKind] = useState<AssetKind>(start ?? 'piece')
  const [query, setQuery] = useState('')
  const [show, setShow] = useState<Show>('all')
  const [found, setFound] = useState<Asset[]>([])
  const [counts, setCounts] = useState<Partial<Record<AssetKind, number>>>({})
  const [tick, setTick] = useState(0)
  const [pickedId, setPickedId] = useState<string | null>(null)
  const [adding, setAdding] = useState(false)
  useEffect(() => api.assets.onChanged(() => setTick((t) => t + 1)), [])
  useEffect(() => void api.assets.counts().then(setCounts, () => undefined), [tick])
  // searched as the user types, once they pause
  useEffect(() => {
    const t = setTimeout(() => void api.assets.find(query, kind).then(setFound, (e: unknown) => toast(clean(e))), 150)
    return () => clearTimeout(t)
  }, [query, kind, tick, toast])
  const ai = useAiFind(query, kind, found, toast)
  // what the library lacks, drawn or made from the words searched with (as beside a prototype, with no work's look to follow)
  const make = useAssetMake({ query, kind, setKind, found, tick, toast })
  const bring = useAssetImport(toast, (added) => added[0] && (setKind(added[0].kind), setShow('all')))

  const all = useMemo(() => [...ai.found, ...found], [ai.found, found])
  const shown = all.filter((a) => (show === 'all' ? true : show === 'unlicensed' ? unlicensed(a) : a.source === show))
  // by area while browsing; in the order found while searching
  const groups = useMemo(() => {
    if (query.trim()) return [{ area: '', list: shown }]
    const by = new Map<string, Asset[]>()
    for (const a of shown) by.set(a.area, [...(by.get(a.area) ?? []), a])
    return [...by].map(([area, list]) => ({ area, list }))
  }, [shown, query])
  const showCount = (id: Show): number => (id === 'all' ? all.length : id === 'unlicensed' ? all.filter(unlicensed).length : all.filter((a) => a.source === id).length)
  const picked = all.find((a) => a.id === pickedId) ?? null
  useEffect(() => {
    if (!adding) return
    const close = (): void => setAdding(false)
    window.addEventListener('pointerdown', close)
    return () => window.removeEventListener('pointerdown', close)
  }, [adding])

  return (
    <div className={`market-page assets-page ${bring.dropping ? 'dropping' : ''}`} {...bring.dropProps}>
      <div className="market-inner">
        <div className="ap-head">
          <LibraryTitles on="assets" onGo={onLibrary} />
          <span className="ap-tools">
            <input className="assets-search" type="search" value={query} placeholder="Search: coin, forest, jump…" aria-label="Search the library" onChange={(e) => setQuery(e.target.value)} />
            <span className="ap-add" onPointerDown={(e) => e.stopPropagation()}>
              <button className="btn small primary" disabled={!!bring.busy} onClick={() => setAdding(!adding)}>
                {bring.busy ?? '+ Add'}
              </button>
              {adding && (
                <div className="pop right">
                  <button className="pop-item" onClick={() => (setAdding(false), bring.pickFiles())}>
                    Add files
                  </button>
                  <button className="pop-item" onClick={() => (setAdding(false), bring.pickFolder())}>
                    Add a folder
                  </button>
                </div>
              )}
            </span>
          </span>
        </div>
        <nav className="kit-tabs hue-tabs" role="tablist" aria-label="Kinds">
          {ASSET_KINDS.map((k) => (
            <HueTab key={k.id} hue={ASSET_LOOK[k.id].hue} on={kind === k.id} {...(counts[k.id] ? { n: counts[k.id] } : {})} onClick={() => (setKind(k.id), setPickedId(null))}>
              {k.label}
            </HueTab>
          ))}
        </nav>
        <div className="ap-filters">
          {SHOWS.filter((s) => s.id === 'all' || showCount(s.id) > 0).map((s) => (
            <button key={s.id} className={`ap-chip ${show === s.id ? 'on' : ''} ${s.id === 'unlicensed' ? 'warn' : ''}`} onClick={() => setShow(s.id)}>
              {s.label}
              <i>{showCount(s.id)}</i>
            </button>
          ))}
          {ai.button}
        </div>
        {make.row && (
          <div className="ap-make">
            {make.row}
            {make.style}
          </div>
        )}
        <div className={`ap-body ${picked ? 'with-card' : ''}`} style={hueStyle(ASSET_LOOK[kind].hue)}>
          <div className="ap-groups">
            {make.drafts > 0 && (
              <section className="ap-group">
                <div className="ap-grid">{make.tiles()}</div>
              </section>
            )}
            {shown.length === 0 && !make.drafts && <p className="assets-none">{query ? 'Nothing matches' : 'None yet: drop files here'}</p>}
            {groups.map((g) => (
              <section key={g.area || 'found'} className="ap-group">
                {g.area && (
                  <h3>
                    {g.area}
                    <i>{g.list.length}</i>
                  </h3>
                )}
                <div className="ap-grid">
                  {g.list.map((a) => (
                    <AssetTile key={a.id} a={a} on={a.id === pickedId} onPick={() => setPickedId(a.id === pickedId ? null : a.id)} />
                  ))}
                </div>
              </section>
            ))}
            {found.length >= 120 && <p className="assets-none">The first 120: search to narrow</p>}
          </div>
          {picked && <AssetCard key={picked.id} a={picked} onClose={() => setPickedId(null)} toast={toast} />}
        </div>
        {bring.inputs}
      </div>
    </div>
  )
}

/** One field of an asset, saved when it is left (only if it changed). */
function Field({ label, value, onSave, long }: { label: string; value: string; onSave: (v: string) => void; long?: boolean }): React.JSX.Element {
  const [v, setV] = useState(value)
  useEffect(() => setV(value), [value])
  const leave = (): void => {
    if (v.trim() !== value.trim()) onSave(v)
  }
  return (
    <label className="ap-field">
      <span>{label}</span>
      {long ? <textarea rows={2} value={v} onChange={(e) => setV(e.target.value)} onBlur={leave} /> : <input value={v} onChange={(e) => setV(e.target.value)} onBlur={leave} onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()} />}
    </label>
  )
}

/** A picked asset: its look, its words and licence to change (not a built-in's), where it came from, and Remove. */
function AssetCard({ a, onClose, toast }: { a: Asset; onClose: () => void; toast: (m: string) => void }): React.JSX.Element {
  const own = a.source !== 'built-in'
  const [pic, setPic] = useState<string | null>(null)
  useEffect(() => {
    if (a.kind === 'picture' && a.file) void api.assets.data(a.id).then(setPic, () => undefined)
  }, [a.id, a.kind, a.file])
  const [sure, setSure] = useState(false)
  // the question shows where it can be read, not below the card's fold
  const sureRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (sure) sureRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  }, [sure])
  const save = (patch: Parameters<typeof api.assets.update>[1]): void => void api.assets.update(a.id, patch).catch((e: unknown) => toast(clean(e)))
  const sound = a.kind === 'sound' || a.kind === 'music' || a.kind === 'voice'
  return (
    <aside className="ap-card" aria-label={a.name}>
      <div className="ap-card-head">
        <span className={`ap-source s-${a.source}`}>{SOURCE_NAME[a.source]}</span>
        <button className="icon-btn" title="Close" onClick={onClose}>
          <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
            <path d="M6 6l12 12M18 6 6 18" />
          </svg>
        </button>
      </div>
      <div className="ap-card-look">
        {pic && <img src={pic} alt="" onLoad={crisp} />}
        {sound && (
          <button className="asset-play big" title="Listen" onClick={() => playAsset(a.id)}>
            <svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true">
              <path d="M8 5.5v13l10-6.5z" />
            </svg>
          </button>
        )}
        {a.kind === 'piece' && <AssetTile a={a} />}
      </div>
      {own ? (
        <>
          <Field label="Name" value={a.name} onSave={(name) => save({ name })} />
          <Field label="Area" value={a.area} onSave={(area) => save({ area })} />
          <Field label="Tags" value={a.tags.join(', ')} onSave={(t) => save({ tags: t.split(',').map((x) => x.trim()).filter(Boolean) })} />
          <Field label="What it is" value={a.about} onSave={(about) => save({ about })} long />
          {a.does !== undefined && <Field label="What it does" value={a.does} onSave={(does) => save({ does })} long />}
          <Field label="Licence" value={a.license ?? ''} onSave={(license) => save({ license })} long />
        </>
      ) : (
        <>
          <b className="ap-card-name">{a.name}</b>
          <dl className="ap-facts">
            <dt>Area</dt>
            <dd>{a.area}</dd>
            <dt>Tags</dt>
            <dd>{a.tags.join(', ')}</dd>
            {a.does && (
              <>
                <dt>What it does</dt>
                <dd>{a.does}</dd>
              </>
            )}
          </dl>
        </>
      )}
      {own && (
        <dl className="ap-facts">
          {a.pack && (
            <>
              <dt>Pack</dt>
              <dd title={a.pack}>{a.pack}</dd>
            </>
          )}
          {a.from && (
            <>
              <dt>From</dt>
              <dd title={a.from}>{a.from}</dd>
            </>
          )}
          <dt>Added</dt>
          <dd>{new Date(a.addedAt).toLocaleDateString()}</dd>
        </dl>
      )}
      {own &&
        (sure ? (
          <div className="ap-sure" ref={sureRef}>
            <b>Remove “{a.name}” from the library?</b>
            <span className="ap-sure-keep">Pieces already placed keep their own copy.</span>
            <span className="ap-sure-acts">
              <button className="btn small" onClick={() => setSure(false)}>
                Keep it
              </button>
              <button className="btn small danger" onClick={() => void api.assets.remove(a.id).then(onClose, (e: unknown) => toast(clean(e)))}>
                Remove
              </button>
            </span>
          </div>
        ) : (
          <button className="ap-remove" onClick={() => setSure(true)}>
            <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M4 7h16M9 7V4.5h6V7M6.5 7l1 12.5h9l1-12.5" />
            </svg>
            Remove
          </button>
        ))}
    </aside>
  )
}
