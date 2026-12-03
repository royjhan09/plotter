import { useEffect, useRef, useState } from 'react'
import { ART_STYLES, ASSET_KINDS, type Asset, type AssetDraft, type AssetKind, type MakeStatus } from '../../shared/assets'
import type { Prototype } from '../../shared/prototype'
import { playAsset } from './sfx'
import './assetLibrary.css'

/**
 * The asset library beside a prototype: search it, pick a kind (pieces, pictures, sounds, music, voice) and drag what you
 * want onto the screen (a picture onto a piece gives it that look; a sound onto a piece plays at one of its moments;
 * music anywhere plays behind the screen). Files dropped here, or added with the buttons, join the library, and the AI
 * names and sorts them.
 */

const api = window.plotter
/** What a dragged asset carries to the screen. */
export const ASSET_DRAG = 'application/x-plotter-asset'
const clean = (e: unknown): string => (e instanceof Error ? e.message : String(e)).replace(/^Error invoking remote method '[^']+': (Error: )?/, '')

export function AssetsPanel({ proto, onClose, onPlace, toast }: { proto: Prototype; onClose: () => void; onPlace: (a: Asset | AssetDraft) => void; toast: (m: string) => void }): React.JSX.Element {
  const [query, setQuery] = useState('')
  const [kind, setKind] = useState<AssetKind>('piece')
  const [found, setFound] = useState<Asset[]>([])
  const [busy, setBusy] = useState<string | null>(null)
  const [dropping, setDropping] = useState(false)
  const [tick, setTick] = useState(0)
  useEffect(() => api.assets.onChanged(() => setTick((t) => t + 1)), [])
  // searched as the user types, once they pause
  useEffect(() => {
    const t = setTimeout(() => void api.assets.find(query, kind).then(setFound, (e: unknown) => toast(clean(e))), 150)
    return () => clearTimeout(t)
  }, [query, kind, tick, toast])
  const sorting = found.some((a) => a.source !== 'built-in' && !a.organized)

  // making: the AI draws or makes what was typed, billed to the user's own key, as drafts kept when kept or used
  const [can, setCan] = useState<MakeStatus | null>(null)
  useEffect(() => void api.assets.makeStatus().then(setCan, () => undefined), [])
  const [drafts, setDrafts] = useState<AssetDraft[]>([])
  const [making, setMaking] = useState(false)
  // a draft placed on the screen was kept: it is in the library now, so it is no longer shown as new
  useEffect(() => setDrafts((x) => x.filter((d) => !found.some((a) => a.source === 'ai' && a.about === d.about))), [found])
  const draws = kind === 'piece' || kind === 'picture'
  // the art style to draw in: the prototype's own look, a preset, or the user's words (the last one picked is kept)
  const [style, setStyle] = useState(() => localStorage.getItem('plotter.assets.style') ?? 'match')
  const [ownStyle, setOwnStyle] = useState(() => localStorage.getItem('plotter.assets.ownStyle') ?? '')
  const pickStyle = (v: string): void => (localStorage.setItem('plotter.assets.style', v), setStyle(v))
  const look = style === 'match' ? proto.style : style === 'own' ? ownStyle : (ART_STYLES.find((s) => s.id === style)?.words ?? proto.style)
  const able = draws ? !!can?.picture : !!can?.sound
  const make = async (about: string): Promise<void> => {
    if (!about.trim() || making) return
    setMaking(true)
    try {
      const d = await api.assets.make(kind, about, draws ? look : undefined)
      setDrafts((x) => [d, ...x.filter((y) => y.about !== about || y.kind !== d.kind)])
      if (d.kind !== kind) setKind(d.kind)
    } catch (e) {
      toast(clean(e))
    } finally {
      setMaking(false)
    }
  }
  const keep = async (d: AssetDraft): Promise<void> => {
    try {
      const a = await api.assets.keep(d)
      setDrafts((x) => x.filter((y) => y !== d))
      toast(`${a.name} is in your library`)
    } catch (e) {
      toast(clean(e))
    }
  }

  /** Files (and folders, with the folder names kept: they tell the AI what is inside) join the library. */
  const bring = async (files: { file: File; from: string }[]): Promise<void> => {
    const keep = files.filter(({ file }) => /^(image|audio)\//.test(file.type) || /\.(png|jpe?g|gif|webp|svg|mp3|wav|ogg|m4a|flac|aac)$/i.test(file.name))
    if (!keep.length) return toast('Only pictures and sounds go in the library.')
    setBusy(`Adding ${keep.length} file${keep.length === 1 ? '' : 's'}…`)
    try {
      const read = await Promise.all(keep.slice(0, 200).map(({ file, from }) => new Promise<{ name: string; mime: string; data: string; from: string }>((ok, fail) => {
        const r = new FileReader()
        r.onload = () => ok({ name: file.name, mime: file.type, data: String(r.result), from })
        r.onerror = () => fail(r.error)
        r.readAsDataURL(file)
      })))
      const added = await api.assets.import(read)
      if (added[0]) setKind(added[0].kind)
      toast(added.length ? `Added ${added.length}: sorting them now` : 'Those are in the library already.')
    } catch (e) {
      toast(clean(e))
    } finally {
      setBusy(null)
    }
  }
  const pickFiles = useRef<HTMLInputElement>(null)
  const pickFolder = useRef<HTMLInputElement>(null)
  const onDropFiles = async (e: React.DragEvent): Promise<void> => {
    e.preventDefault()
    setDropping(false)
    const entries = [...e.dataTransfer.items].map((i) => i.webkitGetAsEntry?.()).filter((x): x is FileSystemEntry => !!x)
    const out: { file: File; from: string }[] = []
    const walk = async (en: FileSystemEntry): Promise<void> => {
      if (en.isFile) out.push({ file: await new Promise<File>((ok, fail) => (en as FileSystemFileEntry).file(ok, fail)), from: en.fullPath.replace(/^\//, '') })
      else if (en.isDirectory) {
        const reader = (en as FileSystemDirectoryEntry).createReader()
        for (;;) {
          const batch = await new Promise<FileSystemEntry[]>((ok, fail) => reader.readEntries(ok, fail))
          if (!batch.length) break
          for (const x of batch) await walk(x)
        }
      }
    }
    for (const en of entries) await walk(en)
    await bring(out)
  }

  return (
    <aside
      className={`assets ${dropping ? 'dropping' : ''}`}
      aria-label="Assets"
      onDragOver={(e) => e.dataTransfer.types.includes('Files') && (e.preventDefault(), setDropping(true))}
      onDragLeave={(e) => !e.currentTarget.contains(e.relatedTarget as Node) && setDropping(false)}
      onDrop={(e) => e.dataTransfer.types.includes('Files') && void onDropFiles(e)}
    >
      <div className="assets-head">
        <b>Assets</b>
        <button className="icon-btn" title="Close" onClick={onClose}>
          <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
            <path d="M6 6l12 12M18 6 6 18" />
          </svg>
        </button>
      </div>
      <input className="assets-search" type="search" autoFocus value={query} placeholder="Search: coin, door, jump…" aria-label="Search the library" onChange={(e) => setQuery(e.target.value)} />
      <div className="assets-kinds" role="tablist">
        {ASSET_KINDS.map((k) => (
          <button key={k.id} role="tab" aria-selected={kind === k.id} className={kind === k.id ? 'on' : ''} onClick={() => setKind(k.id)}>
            {k.label}
          </button>
        ))}
      </div>
      {query.trim() && draws && (
        <span className="assets-style">
          <select className="setting-select" value={style} aria-label="Art style" title="The art style to draw in" onChange={(e) => pickStyle(e.target.value)}>
            <option value="match">Style: like this prototype</option>
            {ART_STYLES.map((s) => (
              <option key={s.id} value={s.id}>
                Style: {s.label}
              </option>
            ))}
            <option value="own">Style: in my own words…</option>
          </select>
          {style === 'own' && <input value={ownStyle} placeholder="e.g. cosy storybook, soft greens" aria-label="Your art style" onChange={(e) => (localStorage.setItem('plotter.assets.ownStyle', e.target.value), setOwnStyle(e.target.value))} />}
        </span>
      )}
      {query.trim() && (
        <button
          className="btn small assets-make"
          disabled={!able || making}
          title={able ? (draws ? 'Draw it with your image model (billed to your image key)' : `Make it with ElevenLabs (billed to your ElevenLabs key)${kind === 'voice' ? ': the words are spoken' : ''}`) : draws ? 'Drawing needs your image key: add it in Market › Image generation' : 'Making sounds needs an ElevenLabs key: add it in a game project’s tools (Sound)'}
          onClick={() => void make(query)}
        >
          {making ? (draws ? 'Drawing…' : 'Making…') : `✦ ${draws ? 'Draw' : 'Make'} “${query.trim().slice(0, 28)}”`}
        </button>
      )}
      <div className="assets-list">
        {drafts
          .filter((d) => (draws ? d.kind === 'picture' : d.kind === kind))
          .map((d) => (
            <DraftTile key={d.data.slice(-40)} d={d} onPlace={() => onPlace(d)} onKeep={() => void keep(d)} onAgain={() => void make(d.about)} onDrop={() => setDrafts((x) => x.filter((y) => y !== d))} busy={making} />
          ))}
        {found.length === 0 && drafts.length === 0 && <p className="assets-none">{query ? 'Nothing matches' : 'None yet: drop files here'}</p>}
        {found.map((a) => (
          <AssetTile key={a.id} a={a} proto={proto} onPlace={() => onPlace(a)} />
        ))}
      </div>
      <div className="assets-foot">
        {busy ?? (sorting ? 'Sorting what you added…' : null)}
        {!busy && (
          <span className="assets-add">
            <button className="btn small" onClick={() => pickFiles.current?.click()}>
              Add files
            </button>
            <button className="btn small" onClick={() => pickFolder.current?.click()}>
              Add a folder
            </button>
          </span>
        )}
        <input ref={pickFiles} type="file" multiple accept="image/*,audio/*" hidden onChange={(e) => (void bring([...(e.target.files ?? [])].map((file) => ({ file, from: file.name }))), (e.target.value = ''))} />
        <input ref={pickFolder} type="file" multiple hidden {...({ webkitdirectory: '' } as Record<string, string>)} onChange={(e) => (void bring([...(e.target.files ?? [])].map((file) => ({ file, from: file.webkitRelativePath || file.name }))), (e.target.value = ''))} />
      </div>
    </aside>
  )
}

/** Something the AI just made: placed or dragged out it is kept; Keep keeps it; Again makes another; × lets it go. */
function DraftTile({ d, onPlace, onKeep, onAgain, onDrop, busy }: { d: AssetDraft; onPlace: () => void; onKeep: () => void; onAgain: () => void; onDrop: () => void; busy: boolean }): React.JSX.Element {
  const sound = d.kind !== 'picture'
  return (
    <div
      className="asset-tile draft"
      draggable
      title={d.about}
      onDragStart={(e) => {
        e.dataTransfer.setData(ASSET_DRAG, JSON.stringify(d))
        e.dataTransfer.effectAllowed = 'copy'
      }}
      onDoubleClick={onPlace}
    >
      <span className="asset-look">
        {!sound && <img src={d.data} alt="" />}
        {sound && (
          <button className="asset-play" title="Listen" onClick={() => void new Audio(d.data).play()} onDoubleClick={(e) => e.stopPropagation()}>
            <svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor" aria-hidden="true">
              <path d="M8 5.5v13l10-6.5z" />
            </svg>
          </button>
        )}
        <i className="asset-new">New</i>
      </span>
      <b>{d.name}</b>
      <span className="asset-draft-acts" onDoubleClick={(e) => e.stopPropagation()}>
        <button className="btn small primary" onClick={onKeep}>
          Keep
        </button>
        <button className="icon-btn" disabled={busy} title="Make another" onClick={onAgain}>
          ↻
        </button>
        <button className="icon-btn" title="Let it go" onClick={onDrop}>
          ×
        </button>
      </span>
    </div>
  )
}

/** One asset: what it looks like (a piece drawn in the prototype's colours, a picture, a ▶ for a sound), dragged out to place it. */
function AssetTile({ a, proto, onPlace }: { a: Asset; proto: Prototype; onPlace: () => void }): React.JSX.Element {
  const [pic, setPic] = useState<string | null>(null)
  useEffect(() => {
    if (a.kind === 'picture' && a.file) void api.assets.data(a.id).then(setPic, () => undefined)
  }, [a.id, a.kind, a.file])
  const [bg, surface, accent, text] = proto.palette
  const first = a.piece?.[0] ?? {}
  const look = (): React.CSSProperties => {
    const job = first['job']
    const role = first['role']
    if (first['kind'] === 'player' || role === 'hero') return { background: accent, color: bg }
    if (job === 'hazard' || role === 'danger') return { background: '#d9302c', color: '#fff' }
    if (job === 'pickup' || job === 'goal' || role === 'cta') return { background: accent, color: bg }
    if (first['kind'] === 'text' || first['kind'] === 'counter') return { background: 'transparent', color: text }
    return { background: surface, color: text }
  }
  const sound = a.kind === 'sound' || a.kind === 'music' || a.kind === 'voice'
  return (
    <div
      className={`asset-tile k-${a.kind}`}
      draggable
      title={[a.about, a.does].filter(Boolean).join(' · ') || a.name}
      onDragStart={(e) => {
        e.dataTransfer.setData(ASSET_DRAG, JSON.stringify(a))
        e.dataTransfer.effectAllowed = 'copy'
      }}
      onDoubleClick={onPlace}
    >
      <span className="asset-look" style={a.kind === 'piece' ? { background: bg } : undefined}>
        {a.kind === 'piece' && (
          <i style={look()}>{String(first['label'] ?? '').slice(0, 6) || (first['kind'] === 'bar' ? '▬▬' : '')}</i>
        )}
        {a.kind === 'picture' && pic && <img src={pic} alt="" />}
        {sound && (
          <button className="asset-play" title="Listen" onClick={() => playAsset(a.id)} onDoubleClick={(e) => e.stopPropagation()}>
            <svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor" aria-hidden="true">
              <path d="M8 5.5v13l10-6.5z" />
            </svg>
          </button>
        )}
      </span>
      <b>{a.name}</b>
      <small>{a.source === 'imported' && !a.organized ? 'Sorting…' : a.area}</small>
    </div>
  )
}
