import { useEffect, useState } from 'react'
import { BUILTIN_PLUGINS, type FeatureUse, type FeaturesSummary } from '../../shared/api'
import { FEATURE_INFO, NAV } from './settingsRail'
import { setFeatures } from './features'
import { when } from './PlanMeter'
import { dayLabel, fmt, pct } from './analysisFormat'

const api = window.plotter

/**
 * Analysis › Features: each built-in feature, whether replies used it and what it carried on every call while on
 * (switching off one never used leaves its parts out of every call), and the pages and panels opened, most first.
 * Summed in the main process when the section opens or its range changes.
 */
const NAME: Record<string, string> = Object.fromEntries([...FEATURE_INFO.map((f) => [f.key, f.name]), ...BUILTIN_PLUGINS.map((p) => [p.key, p.name])])
const FEATURE_KIND: Record<string, string> = { workflow: 'Workflows', board: 'Brainstorms', build: 'Build' }
const PAGE: Record<string, string> = { chat: 'Chats', market: 'Market', company: 'Company', project: 'A project’s page', terminal: 'Terminal' }
const cap = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1)

function pageLabel(name: string): string {
  const [a, b = ''] = name.split(':')
  if (a === 'settings') return `Settings › ${NAV.flatMap((g) => g.items).find((i) => i.tab === b)?.label ?? cap(b)}`
  if (a === 'library') return `Library › ${cap(b)}`
  if (a === 'panel') return `${cap(b)} panel`
  if (a === 'feature') return FEATURE_KIND[b] ?? cap(b)
  return PAGE[name] ?? cap(name)
}
/** On, carried on replies, and none used it or opened it in the range. */
const idle = (f: FeatureUse): boolean => f.on && f.replies > 0 && f.used === 0 && f.opens === 0

export function AnalysisFeatures({ days }: { days: number }): React.JSX.Element {
  const [s, setS] = useState<FeaturesSummary | null>(null)
  const [n, setN] = useState(0)
  useEffect(() => {
    let live = true
    void api.analysis.features(days).then((r) => live && setS(r))
    return () => {
      live = false
    }
  }, [days, n])
  if (!s) return <div className="page-loading" />

  // a feature with nothing recorded (no calls that carried it, never opened) is not known to be unused
  const known = s.features.filter((f) => f.on && (f.replies > 0 || f.opens > 0))
  const idleOnes = known.filter(idle)
  const idleTokens = idleOnes.reduce((t, f) => t + f.tokens, 0)
  const top = s.pages[0]
  const maxTokens = Math.max(1, ...s.features.map((f) => f.tokens))
  const maxOpens = Math.max(1, ...s.pages.map((p) => p.n))
  const off = async (f: FeatureUse): Promise<void> => {
    await setFeatures({ [f.key]: false })
    setN((x) => x + 1)
  }

  return (
    <>
      <div className="usage-tiles">
        <div className="usage-card usage-tile">
          <div className="usage-label">Features in use</div>
          {known.length ? (
            <>
              <div className="usage-big">
                {known.length - idleOnes.length} <span className="usage-big-name">of {known.length}</span>
              </div>
              <div className="usage-sub">{idleOnes.length ? `Not used: ${idleOnes.map((f) => NAME[f.key]).join(', ')}` : ''}</div>
            </>
          ) : (
            <>
              <div className="usage-big">—</div>
              <div className="usage-sub">No calls in this range say what they carried</div>
            </>
          )}
        </div>
        <div className="usage-card usage-tile">
          <div className="usage-label">Carried, not used</div>
          <div className="usage-big">{idleTokens ? fmt(idleTokens) : '—'}</div>
          <div className="usage-sub">{idleTokens ? `tokens on ${Math.max(...idleOnes.map((f) => f.replies))} replies` : ''}</div>
        </div>
        <div className="usage-card usage-tile">
          <div className="usage-label">Opened most</div>
          <div className="usage-big an-name" title={top ? pageLabel(top.name) : undefined}>
            {top ? pageLabel(top.name) : '—'}
          </div>
          <div className="usage-sub">{top ? `${top.n} times · ${s.pages.length} places opened` : ''}</div>
        </div>
      </div>

      <div className="usage-card">
        <div className="usage-title">Built-in features</div>
        <div className="usage-key">
          <span className="used">Used</span>
          <span className="carried">Carried, not used</span>
        </div>
        <table className="usage-parts">
          <thead>
            <tr>
              <th>Feature</th>
              <th className="n">Used in</th>
              <th className="n">Opened</th>
              <th className="bar">Tokens on its calls</th>
              <th className="n">Last opened</th>
              <th className="n" />
            </tr>
          </thead>
          <tbody>
            {s.features.map((f) => {
              const share = f.replies ? f.used / f.replies : 0
              const used = Math.round(f.tokens * share)
              return (
                <tr key={f.key} className={f.on ? '' : 'an-off'}>
                  <td>{NAME[f.key] ?? f.key}</td>
                  <td className="n" title={f.replies ? `${f.used} of ${f.replies} replies` : undefined}>
                    {f.replies ? pct(share) : '—'}
                  </td>
                  <td className="n">{f.opens || '—'}</td>
                  <td className="bar" title={f.tokens ? `${fmt(f.tokens)} tokens` : undefined}>
                    <div className="usage-pbar">
                      {used > 0 && <i className="used" style={{ width: `${(used / maxTokens) * 100}%` }} />}
                      {f.tokens - used > 0 && <i className="carried" style={{ width: `${((f.tokens - used) / maxTokens) * 100}%` }} />}
                    </div>
                  </td>
                  <td className="n">{f.seenAt ? when(f.seenAt) : '—'}</td>
                  <td className="n">
                    {!f.on ? (
                      <span className="an-muted">Off</span>
                    ) : idle(f) ? (
                      <button className="btn small" title={`Leaves it out of every call; switch it on again in Market › Plugins or Settings › Features`} onClick={() => void off(f)}>
                        Switch off
                      </button>
                    ) : null}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>

      <div className="usage-card">
        <div className="usage-title">
          Pages and panels opened
          {s.since && <span className="usage-count">counted since {dayLabel(s.since)}</span>}
        </div>
        {s.pages.length ? (
          <ul className="an-bars">
            {s.pages.map((p) => (
              <li key={`${p.kind}|${p.name}`}>
                <span className="an-bar-name">{pageLabel(p.name)}</span>
                <span className="an-bar">
                  <i style={{ width: `${(p.n / maxOpens) * 100}%` }} />
                </span>
                <span className="usage-num">{p.n}</span>
                <span className="an-muted">{when(p.seenAt)}</span>
              </li>
            ))}
          </ul>
        ) : (
          <div className="usage-empty">Nothing opened in this range</div>
        )}
      </div>
    </>
  )
}
