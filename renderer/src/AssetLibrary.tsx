import { useEffect, useRef, useState } from 'react'
import { ASSET_KINDS, type Asset, type AssetKind } from '../../shared/assets'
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

export function AssetsPanel({ proto, onClose, onPlace, toast }: { proto: Prototype; onClose: () => void; onPlace: (a: Asset) => void; toast: (m: string) => void }): React.JSX.Element {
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
  const sorting = found.some((a) => a.source === 'imported' && !a.organized)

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
      <div className="assets-list">
        {found.length === 0 && <p className="assets-none">{query ? 'Nothing matches' : 'None yet: drop files here'}</p>}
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
