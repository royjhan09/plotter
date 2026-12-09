import { useEffect, useState } from 'react'
import type { DiskGroup, DiskSummary } from '../../shared/api'
import { Steps } from './Analysis'
import { bytes, dayLabel } from './analysisFormat'

const api = window.plotter

/** Each part's name and its colour, fixed by what it is (never by its rank): the four chart colours, then grey. */
const KIND: Record<DiskGroup['kind'], { label: string; viz: string }> = {
  work: { label: 'Your work', viz: 'viz-1' },
  caches: { label: 'Caches', viz: 'viz-2' },
  tools: { label: 'Downloaded tools', viz: 'viz-3' },
  site: { label: 'Sign-ins and site data', viz: 'viz-4' },
  other: { label: 'The other copy’s browser data', viz: 'viz-other' }
}
/** Your work's folders shown by name; the rest are summed as one row. */
const SHOWN = 8
const itemName = (name: string): string => {
  const s = name.replace(/\.(json|bin|cjs)$/, '').replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[-_]/g, ' ').toLowerCase()
  return s.charAt(0).toUpperCase() + s.slice(1)
}

/**
 * Analysis › Disk: what fills Plotter's data folder, by what it is (your work, caches, downloaded tools, sign-ins and
 * site data, the other copy's browser data), measured when the section opens, its size per day from the daily
 * snapshot, and Clear for the caches (asked first; sign-ins and site data stay).
 */
export function AnalysisDisk({ days, onCleared }: { days: number; onCleared?: () => void }): React.JSX.Element {
  const [s, setS] = useState<DiskSummary | null>(null)
  const [clear, setClear] = useState<'ask' | 'clearing' | { freed: number } | null>(null)
  useEffect(() => {
    let live = true
    void api.analysis.disk(days).then((r) => live && setS(r))
    return () => {
      live = false
    }
  }, [days])
  if (!s) return <div className="page-loading" />

  const of = (kind: DiskGroup['kind']): DiskGroup | undefined => s.groups.find((g) => g.kind === kind)
  const total = s.groups.reduce((n, g) => n + g.bytes, 0)
  const caches = of('caches')?.bytes ?? 0
  const work = of('work')
  const tools = of('tools')
  const sized = s.perDay.filter((d) => d.bytes > 0)
  const grew = sized.length > 1 ? sized[sized.length - 1]!.bytes - sized[0]!.bytes : 0
  const most = Math.max(1, ...s.groups.flatMap((g) => g.items.map((x) => x.bytes)))
  const run = async (): Promise<void> => {
    setClear('clearing')
    const r = await api.analysis.clearCaches(days)
    setClear({ freed: Math.max(0, caches - (r.groups.find((g) => g.kind === 'caches')?.bytes ?? 0)) })
    setS(r)
    onCleared?.()
  }

  return (
    <>
      <div className="usage-tiles">
        <div className="usage-card usage-tile">
          <div className="usage-label">Data folder</div>
          <div className="usage-big">{bytes(total)}</div>
          <div className="usage-split">
            {s.groups.map((g) => (
              <i key={g.kind} className={KIND[g.kind].viz} style={{ flexGrow: g.bytes }} title={`${KIND[g.kind].label} ${bytes(g.bytes)}`} />
            ))}
          </div>
          <div className="usage-sub">{grew ? `${grew > 0 ? '+' : '−'}${bytes(Math.abs(grew))} since ${dayLabel(sized[0]!.day)}` : ''}</div>
        </div>
        <div className="usage-card usage-tile">
          <div className="usage-label">Caches</div>
          <div className="usage-big">{caches ? bytes(caches) : '—'}</div>
          {clear === 'ask' ? (
            <div className="an-confirm">
              <span className="usage-sub">Sign-ins and your work stay</span>
              <button className="btn small" onClick={() => setClear(null)}>
                Cancel
              </button>
              <button className="btn small primary" onClick={() => void run()}>
                Clear {bytes(caches)}
              </button>
            </div>
          ) : (
            <>
              <div className="usage-sub">{clear && clear !== 'clearing' ? `Cleared ${bytes(clear.freed)}` : ''}</div>
              <button className="btn small an-check" disabled={!caches || clear === 'clearing'} onClick={() => setClear('ask')}>
                {clear === 'clearing' ? 'Clearing…' : 'Clear'}
              </button>
            </>
          )}
        </div>
        <div className="usage-card usage-tile">
          <div className="usage-label">Downloaded tools</div>
          <div className="usage-big">{tools ? bytes(tools.bytes) : '—'}</div>
          <div className="usage-sub">{tools?.items.map((x) => x.name).join(', ')}</div>
        </div>
        <div className="usage-card usage-tile">
          <div className="usage-label">Your work</div>
          <div className="usage-big">{work ? bytes(work.bytes) : '—'}</div>
          <div className="usage-sub">{work?.items[0] ? `most in ${itemName(work.items[0].name)}` : ''}</div>
        </div>
      </div>

      <div className="usage-card">
        <div className="usage-title">What fills it</div>
        {s.groups.map((g) => {
          const items = g.kind === 'work' && g.items.length > SHOWN + 1 ? [...g.items.slice(0, SHOWN), { name: `${g.items.length - SHOWN} more`, bytes: g.items.slice(SHOWN).reduce((n, x) => n + x.bytes, 0) }] : g.items
          return (
            <div key={g.kind} className="an-group">
              <div className="an-group-head">
                <span className={`usage-sw ${KIND[g.kind].viz}`} />
                <span>{KIND[g.kind].label}</span>
                <span className="an-muted">{bytes(g.bytes)}</span>
              </div>
              <ul className="an-bars">
                {items.map((x) => (
                  <li key={x.name}>
                    <span className="an-bar-name">{g.kind === 'work' ? itemName(x.name) : x.name}</span>
                    <span className="an-bar">
                      <i className={KIND[g.kind].viz} style={{ width: `${(x.bytes / most) * 100}%` }} />
                    </span>
                    <span className="usage-num" />
                    <span className="an-muted">{bytes(x.bytes)}</span>
                  </li>
                ))}
              </ul>
            </div>
          )
        })}
      </div>

      {days > 1 && sized.length > 0 && (
        <div className="usage-card">
          <div className="usage-title">Per day</div>
          <Steps name="Data folder" steps={s.perDay.map((d) => ({ label: dayLabel(d.day), tokens: 0, calls: d.bytes }))} value={(x) => x.calls} show={bytes} />
        </div>
      )}
    </>
  )
}
