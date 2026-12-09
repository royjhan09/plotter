import { useEffect, useState } from 'react'
import type { AppDisk as AppDiskSummary, AppFeatures as AppFeaturesSummary } from '../../shared/api'
import { Steps } from './Analysis'
import { bytes, dayLabel, fmt } from './analysisFormat'

const api = window.plotter

/**
 * A project's Analysis tab, the sections only an app of the user's own has: its pages and features as it recorded
 * them (opened, used, when last), and its folder by top entry (what git ignores is made again by its tools) with its
 * data's size per day.
 */
const lastDay = (at: number): string => new Date(at).toLocaleDateString([], { month: 'short', day: 'numeric' })

export function AppFeatures({ projectId, days }: { projectId: string; days: number }): React.JSX.Element {
  const [s, setS] = useState<AppFeaturesSummary | null>(null)
  useEffect(() => {
    let live = true
    void api.analysis.project.features(projectId, days).then((r) => live && setS(r))
    return () => {
      live = false
    }
  }, [projectId, days])
  if (!s) return <div className="page-loading" />
  return (
    <>
      <Ranked title="Pages opened" rows={s.pages} empty="No page opened in this range" />
      <Ranked title="Features used" rows={s.features} empty="No feature recorded in this range" />
    </>
  )
}

function Ranked({ title, rows, empty }: { title: string; rows: AppFeaturesSummary['pages']; empty: string }): React.JSX.Element {
  const most = Math.max(1, ...rows.map((r) => r.n))
  return (
    <div className="usage-card">
      <div className="usage-title">{title}</div>
      {rows.length ? (
        <ul className="an-bars">
          {rows.map((r) => (
            <li key={r.name}>
              <span className="an-bar-name">{r.name}</span>
              <span className="an-bar">
                <i style={{ width: `${(r.n / most) * 100}%` }} />
              </span>
              <span className="usage-num">{fmt(r.n)}</span>
              <span className="an-muted">last {lastDay(r.lastAt)}</span>
            </li>
          ))}
        </ul>
      ) : (
        <div className="usage-empty">{empty}</div>
      )}
    </div>
  )
}

export function AppDisk({ projectId, days }: { projectId: string; days: number }): React.JSX.Element {
  const [s, setS] = useState<AppDiskSummary | null>(null)
  useEffect(() => {
    let live = true
    void api.analysis.project.disk(projectId, days).then((r) => live && setS(r))
    return () => {
      live = false
    }
  }, [projectId, days])
  if (!s) return <div className="page-loading" />
  const total = s.parts.reduce((n, p) => n + p.bytes, 0)
  const rebuilt = s.parts.filter((p) => p.rebuildable).reduce((n, p) => n + p.bytes, 0)
  const data = [...s.perDay].reverse().find((d) => d.bytes > 0)
  const most = Math.max(1, ...s.parts.map((p) => p.bytes))
  return (
    <>
      <div className="usage-tiles">
        <div className="usage-card usage-tile">
          <div className="usage-label">Project folder</div>
          <div className="usage-big">{total ? bytes(total) : '—'}</div>
          <div className="usage-split">
            <i className="viz-1" style={{ flexGrow: total - rebuilt }} title={`Yours ${bytes(total - rebuilt)}`} />
            <i className="viz-other" style={{ flexGrow: rebuilt }} title={`Made by its tools ${bytes(rebuilt)}`} />
          </div>
        </div>
        <div className="usage-card usage-tile">
          <div className="usage-label">Yours</div>
          <div className="usage-big">{total ? bytes(total - rebuilt) : '—'}</div>
          <div className="usage-sub">{s.parts.find((p) => !p.rebuildable) ? `most in ${s.parts.find((p) => !p.rebuildable)!.name}` : ''}</div>
        </div>
        <div className="usage-card usage-tile">
          <div className="usage-label">Made by its tools</div>
          <div className="usage-big">{rebuilt ? bytes(rebuilt) : '—'}</div>
          <div className="usage-sub">{s.parts.filter((p) => p.rebuildable).slice(0, 3).map((p) => p.name).join(', ')}</div>
        </div>
        <div className="usage-card usage-tile">
          <div className="usage-label">The app’s data</div>
          <div className="usage-big">{data ? bytes(data.bytes) : '—'}</div>
          <div className="usage-sub">{data ? dayLabel(data.day) : ''}</div>
        </div>
      </div>

      <div className="usage-card">
        <div className="usage-title">What fills the folder</div>
        <ul className="an-bars">
          {s.parts.map((p) => (
            <li key={p.name}>
              <span className="an-bar-name">{p.name}</span>
              <span className="an-bar">
                <i className={p.rebuildable ? 'viz-other' : 'viz-1'} style={{ width: `${(p.bytes / most) * 100}%` }} />
              </span>
              <span className="usage-num" />
              <span className="an-muted">{bytes(p.bytes)}</span>
            </li>
          ))}
        </ul>
      </div>

      {days > 1 && s.perDay.some((d) => d.bytes > 0) && (
        <div className="usage-card">
          <div className="usage-title">Per day</div>
          <Steps name="The app’s data" steps={s.perDay.map((d) => ({ label: dayLabel(d.day), tokens: 0, calls: d.bytes }))} value={(x) => x.calls} show={bytes} />
        </div>
      )}
    </>
  )
}
