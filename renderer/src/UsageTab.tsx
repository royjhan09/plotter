import { useEffect, useState } from 'react'
import type { PlanWho, UsageGroup, UsagePart, UsagePlan, UsageSummary } from '../../shared/api'
import { usePlanUsage } from './PlanMeter'
import { askDraft } from './draft'

const api = window.plotter

/**
 * Settings › Usage: where the plans' tokens went, from Plotter's usage record (read when the tab opens, summed in the
 * main process; nothing runs while it is open). Each plan has its own ring and its own per-day scale (their limits are
 * separate, and Claude Code's turns dwarf ChatGPT's calls); picking a slice shows what those calls carried and how
 * often a reply used each part. Look into this hands that table to a new chat; nothing asks a model by itself.
 */

type Measure = 'tokens' | 'calls'
const RANGES: [number, string][] = [
  [1, 'Today'],
  [7, '7 days'],
  [28, '28 days']
]
const PLAN_NAME: Record<PlanWho, string> = { chatgpt: 'ChatGPT plan', claude: 'Claude plan' }
/** Slices in the categorical order; past four, the rest fold into Other. */
const SLICES = 4

const fmt = (n: number): string => {
  const a = Math.abs(n)
  const s = a >= 1e6 ? `${(a / 1e6).toFixed(1)}M` : a >= 1e4 ? `${Math.round(a / 1e3)}k` : a >= 1e3 ? `${(a / 1e3).toFixed(1)}k` : String(Math.round(a))
  return n < 0 ? `−${s}` : s
}
const money = (n: number): string => `$${n >= 100 ? Math.round(n) : n.toFixed(2)}`

export function UsageTab({ onNewChat }: { onNewChat?: () => void }): React.JSX.Element {
  const [days, setDays] = useState(7)
  const [measure, setMeasure] = useState<Measure>('tokens')
  const [focus, setFocus] = useState<{ who: PlanWho; group: string } | undefined>()
  const [s, setS] = useState<UsageSummary | null>(null)
  const plan = usePlanUsage()
  useEffect(() => {
    let live = true
    void api.plan.summary(days, focus).then((r) => live && setS(r))
    return () => {
      live = false
    }
  }, [days, focus])

  const value = (x: { tokens: number; calls: number }): number => (measure === 'tokens' ? x.tokens : x.calls)
  const gpt = s?.plans.find((p) => p.who === 'chatgpt')
  const claude = s?.plans.find((p) => p.who === 'claude')
  const both = (gpt?.tokens ?? 0) + (claude?.tokens ?? 0)
  const fiveHour = plan?.claude.windows['five_hour']
  const look = (): void => {
    if (!s?.focus) return
    const f = s.focus
    const rows = f.parts.map((p) => `- ${p.label}: ${p.chars} characters a call, ${fmt(p.tokens)} tokens${p.used !== undefined ? `, used in ${p.used} of ${p.replies} replies` : ''}${p.saving !== undefined ? `, opening it when needed: ${fmt(p.saving)} tokens` : ''}`)
    askDraft(null, `Look into this from my Plotter usage (${PLAN_NAME[f.who]} › ${f.label}, last ${days === 1 ? 'day' : `${days} days`}: ${f.replies} replies, ${f.calls} calls). Which of these parts are worth loading only when needed, and what would it change?\n${rows.join('\n')}`)
    onNewChat?.()
  }

  return (
    <div className="usage">
      <div className="usage-head">
        <h3>Usage</h3>
        <div className="segmented">
          {RANGES.map(([d, label]) => (
            <button key={d} className={days === d ? 'on' : ''} onClick={() => setDays(d)}>
              {label}
            </button>
          ))}
        </div>
        <div className="segmented">
          <button className={measure === 'tokens' ? 'on' : ''} onClick={() => setMeasure('tokens')}>
            Tokens
          </button>
          <button className={measure === 'calls' ? 'on' : ''} onClick={() => setMeasure('calls')}>
            Calls
          </button>
        </div>
      </div>

      <div className="usage-tiles">
        <div className="usage-card usage-tile">
          <div className="usage-label">ChatGPT plan · last 5 hours</div>
          <div className="usage-big">{plan?.chatgpt.limitAt ? 'Limit reached' : fmt(plan?.chatgpt.spent5h ?? 0)}</div>
          <div className="usage-sub">{fmt(plan?.chatgpt.spentWeek ?? 0)} this week</div>
        </div>
        <div className="usage-card usage-tile">
          <div className="usage-label">Claude plan · {RANGES.find(([d]) => d === days)?.[1].toLowerCase()}</div>
          <div className="usage-big">{fmt(claude ? value(claude) : 0)}</div>
          <div className="usage-sub">
            {[claude?.tokens ? `${Math.round((claude.cached / Math.max(1, claude.tokens)) * 100)}% from cache` : '', claude?.costUsd ? `${money(claude.costUsd)} at API prices` : '', fiveHour ? `5-hour ${Math.round(Math.min(1, fiveHour.used) * 100)}%` : ''].filter(Boolean).join(' · ') || '—'}
          </div>
        </div>
        <div className="usage-card usage-tile">
          <div className="usage-label">Where it went</div>
          {both ? (
            <>
              <div className="usage-big">
                {Math.round(((claude?.tokens ?? 0) / both) * 100)}% <span className="usage-big-name">Claude Code</span>
              </div>
              <div className="usage-split" title={`Claude Code ${fmt(claude?.tokens ?? 0)} · ChatGPT ${fmt(gpt?.tokens ?? 0)}`}>
                <i className="plan-a" style={{ flexGrow: claude?.tokens ?? 0 }} />
                <i className="plan-b" style={{ flexGrow: gpt?.tokens ?? 0 }} />
              </div>
              <div className="usage-sub">
                Claude Code {fmt(claude?.tokens ?? 0)} · ChatGPT {fmt(gpt?.tokens ?? 0)}
              </div>
            </>
          ) : (
            <div className="usage-big">—</div>
          )}
        </div>
      </div>

      {s && (
        <div className="usage-two">
          {s.plans.map((p) => (
            <Ring key={p.who} plan={p} value={value} on={s.focus?.who === p.who ? s.focus.group : undefined} onPick={(group) => setFocus({ who: p.who, group })} />
          ))}
        </div>
      )}

      {s && (
        <div className="usage-card">
          <div className="usage-title" title="Each plan on its own scale">
            {days === 1 ? 'Per hour' : 'Per day'}
          </div>
          <div className="usage-two flat">
            {s.plans.map((p) => (
              <Steps key={p.who} name={PLAN_NAME[p.who]} steps={p.steps} value={value} />
            ))}
          </div>
        </div>
      )}

      {s && (s.focus ? <Parts focus={s.focus} onLook={look} /> : <div className="usage-card usage-empty">No calls with their parts recorded in this range</div>)}
    </div>
  )
}

/**
 * A plan's share by what its calls were for: up to four slices in the fixed order, the rest in grey (Other, or Before
 * the record when that is all: those calls say nothing of their parts, so they are never a colour to pick).
 */
function Ring({ plan, value, on, onPick }: { plan: UsagePlan; value: (x: UsageGroup) => number; on?: string; onPick: (group: string) => void }): React.JSX.Element {
  const groups = [...plan.groups].sort((a, b) => value(b) - value(a)).filter((g) => value(g) > 0)
  const known = groups.filter((g) => g.key !== 'earlier')
  const shown = known.slice(0, SLICES)
  const rest = groups.filter((g) => !shown.includes(g))
  const restLabel = rest.length === 1 ? (rest[0]?.label ?? 'Other') : 'Other'
  const slices = [...shown.map((g, i) => ({ key: g.key, label: g.label, v: value(g), cls: `viz-${i + 1}`, pick: true })), ...(rest.length ? [{ key: 'other', label: restLabel, v: rest.reduce((n, g) => n + value(g), 0), cls: 'viz-other', pick: false }] : [])]
  const total = slices.reduce((n, x) => n + x.v, 0)
  const R = 58
  const C = 75
  let a0 = -Math.PI / 2
  const arcs = slices.map((x) => {
    const sweep = total ? (x.v / total) * Math.PI * 2 : 0
    // a 2px gap between slices, so neighbours never run together
    const a1 = a0 + Math.max(0, sweep - (slices.length > 1 ? 2 / R : 0))
    const p = (a: number): string => `${C + R * Math.cos(a)} ${C + R * Math.sin(a)}`
    const d = sweep >= Math.PI * 2 - 1e-6 ? `M ${C} ${C - R} A ${R} ${R} 0 1 1 ${C - 0.01} ${C - R}` : `M ${p(a0)} A ${R} ${R} 0 ${a1 - a0 > Math.PI ? 1 : 0} 1 ${p(a1)}`
    a0 += sweep
    return { ...x, d }
  })
  return (
    <div className="usage-card">
      <div className="usage-title">{PLAN_NAME[plan.who]}</div>
      {total ? (
        <div className="usage-ring">
          <svg viewBox="0 0 150 150" width="150" height="150" role="img" aria-label={`${PLAN_NAME[plan.who]} by what it was for`}>
            {arcs.map((x) => (
              <path key={x.key} d={x.d} className={`usage-arc ${x.cls} ${on === x.key ? 'on' : ''} ${x.pick ? 'pick' : ''}`} onClick={x.pick ? () => onPick(x.key) : undefined}>
                <title>{`${x.label}: ${fmt(x.v)}`}</title>
              </path>
            ))}
            <text x={C} y={C + 6} textAnchor="middle" className="usage-ring-total">
              {fmt(total)}
            </text>
          </svg>
          <ul className="usage-legend">
            {slices.map((x) => (
              <li key={x.key}>
                <button className={on === x.key ? 'on' : ''} disabled={!x.pick} onClick={() => onPick(x.key)} title={x.key === 'other' && rest.length > 1 ? rest.map((g) => `${g.label} ${fmt(value(g))}`).join(' · ') : undefined}>
                  <span className={`usage-sw ${x.cls}`} />
                  <span className="usage-legend-name">{x.label}</span>
                  <span className="usage-num">{fmt(x.v)}</span>
                  <span className="usage-pct">{Math.round((x.v / total) * 100)}%</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <div className="usage-empty">Nothing yet</div>
      )}
    </div>
  )
}

/** A plan per day (or hour), on its own scale, each bar labelled where it has a value. */
function Steps({ name, steps, value }: { name: string; steps: UsagePlan['steps']; value: (x: { tokens: number; calls: number }) => number }): React.JSX.Element {
  const max = Math.max(1, ...steps.map(value))
  const every = steps.length > 12 ? Math.ceil(steps.length / 7) : 1
  return (
    <div>
      <div className="usage-label">{name}</div>
      <div className="usage-steps" style={{ gridTemplateColumns: `repeat(${steps.length}, 1fr)` }}>
        {steps.map((x, i) => {
          const v = value(x)
          return (
            <div key={i} className="usage-step" title={`${x.label}: ${fmt(v)}`}>
              <span className="usage-step-v">{v && steps.length <= 12 ? fmt(v) : ''}</span>
              <i style={{ height: v ? `max(2px, ${(v / max) * 100}%)` : 0 }} />
              <span className="usage-step-l">{i % every === 0 || i === steps.length - 1 ? x.label : ''}</span>
            </div>
          )
        })}
      </div>
    </div>
  )
}

/** What one group's calls carried: each part's tokens, split into the replies that used it and those that only carried it. */
function Parts({ focus, onLook }: { focus: NonNullable<UsageSummary['focus']>; onLook: () => void }): React.JSX.Element {
  const max = Math.max(1, ...focus.parts.map((p) => p.tokens))
  const idle = focus.parts.filter((p) => p.idle)
  const idleTokens = idle.reduce((n, p) => n + (p.saving ?? 0), 0)
  const width = (v: number): string => `${(v / max) * 100}%`
  const share = (p: UsagePart): number => (p.used !== undefined && p.replies ? p.used / p.replies : 1)
  return (
    <div className="usage-card">
      <div className="usage-label">
        {PLAN_NAME[focus.who]} › {focus.label}
      </div>
      <div className="usage-title">
        What each call carried <span className="usage-count">
          {focus.replies} {focus.who === 'claude' ? 'turns' : 'replies'} · {focus.calls} calls
        </span>
      </div>
      {focus.parts.length ? (
        <>
          <div className="usage-key">
            <span className="used">Used</span>
            <span className="carried">Carried, not used</span>
          </div>
          <table className="usage-parts">
            <thead>
              <tr>
                <th>Part</th>
                <th className="n">Per call</th>
                <th className="n">Used in</th>
                <th className="bar">Tokens</th>
                <th className="n" title="Opened only when a reply needs it: its tokens on replies that do not use it, less a round for each that does">
                  If opened when needed
                </th>
              </tr>
            </thead>
            <tbody>
              {focus.parts.map((p) => {
                const used = Math.round(p.tokens * share(p))
                return (
                  <tr key={p.name}>
                    <td>{p.label}</td>
                    <td className="n">{p.chars.toLocaleString()}</td>
                    <td className="n" title={p.used !== undefined ? `${p.used} of ${p.replies} replies` : 'Its use does not show'}>
                      {p.used === undefined ? '—' : `${Math.round(share(p) * 100)}%`}
                    </td>
                    <td className="bar" title={`${fmt(p.tokens)} tokens`}>
                      <div className="usage-pbar">
                        {used > 0 && <i className="used" style={{ width: width(used) }} />}
                        {p.tokens - used > 0 && <i className="carried" style={{ width: width(p.tokens - used) }} />}
                      </div>
                    </td>
                    <td className="n">{p.saving === undefined ? '—' : p.saving > 0 ? fmt(-p.saving) : 'Keep'}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
          {idle.length > 0 && (
            <div className="usage-find">
              <span>
                <b>Never used:</b> {idle.map((p) => p.label).join(', ')} rode on {focus.replies} replies and none used them: about {fmt(idleTokens)} tokens.
              </span>
              <button className="btn small" onClick={onLook}>
                Look into this
              </button>
            </div>
          )}
        </>
      ) : (
        <div className="usage-empty">No parts recorded for these calls</div>
      )}
    </div>
  )
}
