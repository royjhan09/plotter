import { useEffect, useState } from 'react'
import type { CostsSummary } from '../../shared/api'
import { Steps } from './Analysis'
import { dayLabel, dur, fmt, money } from './analysisFormat'

const api = window.plotter

/**
 * Analysis › Costs: what the paid services were called for over the range (calls, failures, their time, and dollars
 * only where the service's answer gave them, so no price list is kept in the app), each with its own page for the
 * bill, the calls per day, and Claude Code's estimate at API prices beside them (on a plan it is not billed). A
 * project's also lists the paid services its code calls that recorded nothing yet, so a cost is seen before it runs.
 */
export function AnalysisCosts({ days, project }: { days: number; project?: string }): React.JSX.Element {
  const [s, setS] = useState<CostsSummary | null>(null)
  useEffect(() => {
    let live = true
    void (project ? api.analysis.project.costs(project, days) : api.analysis.costs(days)).then((r) => live && setS(r))
    return () => {
      live = false
    }
  }, [days, project])
  if (!s) return <div className="page-loading" />

  const calls = s.services.reduce((n, x) => n + x.calls, 0)
  const fails = s.services.reduce((n, x) => n + x.fails, 0)
  const usd = s.services.reduce((n, x) => n + x.usd, 0)
  const priced = s.services.filter((x) => x.usd > 0)
  // a service found in its code but never called yet gave no price to miss
  const unpriced = s.services.filter((x) => x.calls > 0 && x.usd === 0)

  return (
    <>
      <div className="usage-tiles">
        <div className="usage-card usage-tile">
          <div className="usage-label">Paid calls</div>
          <div className="usage-big">{calls || '—'}</div>
          <div className="usage-sub">{calls ? (fails ? `${fails} failed` : 'none failed') : ''}</div>
        </div>
        <div className="usage-card usage-tile">
          <div className="usage-label">Reported cost</div>
          <div className="usage-big">{usd ? money(usd) : '—'}</div>
          <div className="usage-sub" title={unpriced.length ? `No price in their answers: ${unpriced.map((x) => x.name).join('; ')}` : undefined}>
            {[priced.length ? `from ${priced.length === 1 ? priced[0]!.name : `${priced.length} services`}` : '', unpriced.length ? `${unpriced.length} ${unpriced.length === 1 ? 'service gives' : 'services give'} no price` : ''].filter(Boolean).join(' · ')}
          </div>
        </div>
        <div className="usage-card usage-tile">
          <div className="usage-label">Claude Code at API prices</div>
          <div className="usage-big">{s.claude.usd ? money(s.claude.usd) : '—'}</div>
          <div className="usage-sub">{s.claude.usd ? `${fmt(s.claude.tokens)} tokens · on your plan, not billed` : ''}</div>
        </div>
      </div>

      <div className="usage-card">
        <div className="usage-title">By service</div>
        {s.services.length ? (
          <table className="usage-parts">
            <thead>
              <tr>
                <th>Service</th>
                <th className="n">Calls</th>
                <th className="n">Failed</th>
                <th className="n">Usual time</th>
                <th className="n">Slowest</th>
                <th className="n">Cost</th>
                <th className="n" />
              </tr>
            </thead>
            <tbody>
              {s.services.map((x) => (
                <tr key={x.id}>
                  <td title={x.where ? `In its code: ${x.where.join(', ')}` : undefined}>{x.name}</td>
                  {x.calls ? (
                    <>
                      <td className="n">{x.calls}</td>
                      <td className="n">{x.fails || '—'}</td>
                      <td className="n">{x.ms ? dur(x.ms) : '—'}</td>
                      <td className="n">{x.slowest ? dur(x.slowest) : '—'}</td>
                      <td className="n">{x.usd ? money(x.usd) : <span className="an-muted" title="Its answers give no price">Not reported</span>}</td>
                    </>
                  ) : (
                    <td colSpan={5} className="n an-muted">
                      In its code, no calls recorded yet
                    </td>
                  )}
                  <td className="n">
                    {x.site && (
                      <button className="link" onClick={() => void api.analysis.openSite(x.site!)}>
                        Its page ↗
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <div className="usage-empty">No calls to paid services in this range</div>
        )}
      </div>

      {calls > 0 && (
        <div className="usage-card">
          <div className="usage-title">Per day</div>
          <Steps name="Paid calls" steps={s.perDay.map((d) => ({ label: dayLabel(d.day), tokens: 0, calls: d.calls }))} value={(x) => x.calls} />
        </div>
      )}
    </>
  )
}
