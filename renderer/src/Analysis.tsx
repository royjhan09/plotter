import { Fragment, lazy, Suspense, useEffect, useState } from 'react'
import type { AnalysisWarning, PlanForecast, PlanWho, ProjectAnalysisState, ProjectRun, UsageGroup, UsageOutcome, UsagePart, UsagePlan, UsageSummary } from '../../shared/api'
import { when, windowName } from './PlanMeter'
import { useLook, Warnings, WARNING_SECTION, type Look } from './AnalysisWarnings'
import { FixContext, FixIt, FixLines, useFixes } from './AnalysisFix'
import { dayLabel, dur, fmt, money, pct } from './analysisFormat'
import { RunStoryPanel } from './AnalysisRun'

const Features = lazy(() => import('./AnalysisFeatures').then((m) => ({ default: m.AnalysisFeatures })))
const Costs = lazy(() => import('./AnalysisCosts').then((m) => ({ default: m.AnalysisCosts })))
const Speed = lazy(() => import('./AnalysisSpeed').then((m) => ({ default: m.AnalysisSpeed })))
const Disk = lazy(() => import('./AnalysisDisk').then((m) => ({ default: m.AnalysisDisk })))
const AppFeatures = lazy(() => import('./AnalysisApp').then((m) => ({ default: m.AppFeatures })))
const AppDisk = lazy(() => import('./AnalysisApp').then((m) => ({ default: m.AppDisk })))

const api = window.plotter

/**
 * Settings › Analysis: what Plotter uses and costs, from its own records (read when a section opens, summed in the
 * main process; nothing runs while it is open). Each section but Tokens loads the first time it is picked. Tokens: each plan's limits ahead (where they stand and when they would
 * fill at the recent rate), the share of work lost to stopped, failed or reworked replies, each plan's ring by what its
 * calls were for on its own scale, and what the picked slice's calls carried. Warnings (worked out in main from the
 * records) head their section; Look into this saves the finding in the Lab with the figure it should move, and puts
 * its question in a new chat; nothing asks a model by itself. With a project, the same sections show what building it
 * cost (its chats) and what its app recorded in its folder (its pages and features, paid calls, speed, the folder).
 */

type Section = 'tokens' | 'features' | 'costs' | 'speed' | 'disk'
type Measure = 'tokens' | 'calls'
const SECTIONS: [Section, string][] = [
  ['tokens', 'Tokens'],
  ['features', 'Features'],
  ['costs', 'Costs'],
  ['speed', 'Speed'],
  ['disk', 'Disk']
]
const RANGES: [number, string][] = [
  [1, 'Today'],
  [7, '7 days'],
  [28, '28 days']
]
const PLAN_NAME: Record<PlanWho, string> = { chatgpt: 'ChatGPT plan', claude: 'Claude plan' }
const OUTCOME: Record<UsageOutcome, string> = { again: 'Reworked', stopped: 'Stopped', failed: 'Failed', blocked: 'Blocked' }
/** Slices in the categorical order; past four, the rest fold into Other. */
const SLICES = 4
/** The share of a limit where its bar turns amber, as on the plan meter. */
const WARN = 0.8


/** What Add recording asks of Claude Code (for the model): the part where it fits, the same lines where it does not. */
const RECORDING_HOW =
  'part_copy app-records and wire it in as it says (pages opened, features used, paid calls, start-up, slow frames, a daily size). An app not in TypeScript writes the same itself: one JSON object a line, {at: Unix ms, kind, name, n?, ms?, ok?, usd?}; kinds open and use (name: the page or feature), paid (ok, ms, usd only where the service gives it), slow (name: the page; n slow frames, ms the worst), start (name window or paint; ms from launch), disk (name data; n bytes of its own data), to .plotter/records/events/YYYY-MM-DD.jsonl in the project while it runs from source; .plotter/records/ git-ignored.'

export function Analysis({ project, onNewChat, onOpenChat, warnings = [], onDismiss, onRefresh }: { project?: string; onNewChat?: (seed?: string) => void; /** A project's: opens a fix's chat. */ onOpenChat?: (chatId: string) => void; warnings?: AnalysisWarning[]; onDismiss?: (w: AnalysisWarning) => void; onRefresh?: () => void }): React.JSX.Element {
  const [picked, setSection] = useState<Section>('tokens')
  const [days, setDays] = useState(7)
  const [measure, setMeasure] = useState<Measure>('tokens')
  const [state, setState] = useState<ProjectAnalysisState | null>(null)
  useEffect(() => {
    let live = true
    if (project) void api.analysis.project.state(project).then((r) => live && setState(r))
    return () => {
      live = false
    }
  }, [project])
  // a check or a fix changed a figure: read the project's figures and warnings again
  const reread = (): void => {
    if (project) void api.analysis.project.state(project).then(setState)
    onRefresh?.()
  }
  const look = useLook(onNewChat)
  const fixes = useFixes(project, state?.folder ?? null, onOpenChat, reread)
  const warned = new Set(warnings.map((w) => WARNING_SECTION[w.kind]))
  // a project with no folder yet has only what building it cost
  const sections = project && !state?.folder ? SECTIONS.slice(0, 1) : SECTIONS
  const section = sections.some(([k]) => k === picked) ? picked : 'tokens'
  const silent = !!project && !!state?.folder && !state.recording && section !== 'tokens' && section !== 'disk'
  return (
    <FixContext.Provider value={fixes}>
    <div className="analysis">
      <div className="usage-head">
        {!project && <h3>Analysis</h3>}
        {sections.length > 1 && (
          <div className="segmented">
            {sections.map(([k, label]) => (
              <button key={k} className={section === k ? 'on' : ''} onClick={() => setSection(k)}>
                {label}
                {warned.has(k as never) && <span className="an-warn-dot" />}
              </button>
            ))}
          </div>
        )}
        <div className="segmented">
          {RANGES.map(([d, label]) => (
            <button key={d} className={days === d ? 'on' : ''} onClick={() => setDays(d)}>
              {label}
            </button>
          ))}
        </div>
        {section === 'tokens' && (
          <div className="segmented">
            <button className={measure === 'tokens' ? 'on' : ''} onClick={() => setMeasure('tokens')}>
              Tokens
            </button>
            <button className={measure === 'calls' ? 'on' : ''} onClick={() => setMeasure('calls')}>
              Calls
            </button>
          </div>
        )}
      </div>
      <FixLines />
      <Warnings list={warnings.filter((w) => WARNING_SECTION[w.kind] === section)} days={days} onDismiss={(w) => onDismiss?.(w)} look={look} project={!!project} />
      {silent && (
        <div className="usage-card usage-empty an-silent">
          This app keeps no record yet
          <FixIt
            label="Add recording"
            from={0}
            how={RECORDING_HOW}
            l={{
              title: 'The app records what it does',
              claim: 'The app keeps no record, so its pages, features, paid calls and speed cannot be read.',
              predicted: { metric: { kind: 'recording' }, to: 1, days, basis: 'Its record, once it runs from source' },
              ask: ''
            }}
          />
        </div>
      )}
      {section === 'tokens' && <Tokens project={project} days={days} measure={measure} look={look} />}
      {section === 'tokens' && project && <Runs project={project} days={days} onOpenChat={onOpenChat} />}
      {section === 'features' && !silent && (
        <Suspense fallback={<div className="page-loading" />}>{project ? <AppFeatures projectId={project} days={days} /> : <Features days={days} />}</Suspense>
      )}
      {/* the paid services its code calls are known before it records anything */}
      {section === 'costs' && (
        <Suspense fallback={<div className="page-loading" />}>
          <Costs days={days} project={project} />
        </Suspense>
      )}
      {section === 'speed' && (
        <Suspense fallback={<div className="page-loading" />}>
          <Speed days={days} look={look} project={project} budget={state?.budget ?? null} budgetWarned={warnings.some((w) => w.kind === 'startCode')} onChecked={reread} />
        </Suspense>
      )}
      {section === 'disk' && (
        <Suspense fallback={<div className="page-loading" />}>{project ? <AppDisk projectId={project} days={days} /> : <Disk days={days} onCleared={onRefresh} />}</Suspense>
      )}
    </div>
    </FixContext.Provider>
  )
}

function Tokens({ project, days, measure, look: lookInto }: { project?: string; days: number; measure: Measure; look: (l: Look) => void }): React.JSX.Element {
  const [focus, setFocus] = useState<{ who: PlanWho; group: string } | undefined>()
  const [s, setS] = useState<(UsageSummary & { countedFrom?: string }) | null>(null)
  useEffect(() => {
    let live = true
    void (project ? api.analysis.project.tokens(project, days, focus) : api.plan.summary(days, focus)).then((r) => live && setS(r))
    return () => {
      live = false
    }
  }, [project, days, focus])

  const value = (x: { tokens: number; calls: number }): number => (measure === 'tokens' ? x.tokens : x.calls)
  const gpt = s?.plans.find((p) => p.who === 'chatgpt')
  const claude = s?.plans.find((p) => p.who === 'claude')
  const both = (gpt?.tokens ?? 0) + (claude?.tokens ?? 0)
  const look = (): void => {
    if (!s?.focus) return
    const f = s.focus
    const rows = f.parts.map((p) => `- ${p.label}: ${p.chars} characters a call, ${fmt(p.tokens)} tokens${p.used !== undefined ? `, used in ${p.used} of ${p.replies} replies` : ''}${p.saving !== undefined ? `, opening it when needed: ${fmt(p.saving)} tokens` : ''}`)
    const idle = f.parts.filter((p) => p.idle)
    const names = idle.map((p) => p.label).join(', ')
    // never used: opened only when needed, they would cost next to nothing
    lookInto({
      title: `Load ${names} only when needed`,
      claim: `${PLAN_NAME[f.who]} › ${f.label}: ${names} rode on ${f.replies} replies and none used them.`,
      predicted: { metric: { kind: 'parts', who: f.who, parts: idle.map((p) => p.name), label: names }, to: 0, days, basis: `Used in none of ${f.replies} replies` },
      ask: `Look into this from my Plotter usage (${PLAN_NAME[f.who]} › ${f.label}, last ${days === 1 ? 'day' : `${days} days`}: ${f.replies} replies, ${f.calls} calls). Which of these parts are worth loading only when needed, and what would it change?\n${rows.join('\n')}`
    })
  }

  return (
    <>
      <div className="usage-tiles">
        {project ? (
          <Building plans={s?.plans ?? []} countedFrom={s?.countedFrom} />
        ) : (
          (['chatgpt', 'claude'] as const).map((who) => <Limits key={who} who={who} list={s?.forecast?.filter((f) => f.who === who) ?? []} />)
        )}
        <div className="usage-card usage-tile">
          <div className="usage-label">Where it went</div>
          {both ? (
            <>
              <div className="usage-big">
                {pct((claude?.tokens ?? 0) / both)} <span className="usage-big-name">Claude Code</span>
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
        <Lost plans={s?.plans ?? []} total={both} />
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

      {s && !project && (s.focus ? <Parts focus={s.focus} onLook={look} /> : <div className="usage-card usage-empty">No calls with their parts recorded in this range</div>)}
    </>
  )
}

/**
 * A plan's limits ahead: the window nearest to full as the headline, its bar used now (solid) and where it would
 * stand at its reset at the last 2 hours' rate (light), when it would fill, and the plan's other windows in one line.
 */
function Limits({ who, list }: { who: PlanWho; list: PlanForecast[] }): React.JSX.Element {
  const known = list.filter((f) => f.used !== undefined).sort((a, b) => (b.ahead ?? b.used ?? 0) - (a.ahead ?? a.used ?? 0))
  const top = known[0]
  const gpt = list.find((f) => f.who === 'chatgpt')
  const window = top ? (who === 'chatgpt' ? '5 hours' : windowName(top.window)) : who === 'chatgpt' ? '5 hours' : ''
  const out = (top?.used ?? 0) >= 1
  const learned = gpt?.limit ? `About ${fmt(gpt.limit)} tokens, learned from ${gpt.hits} limit${gpt.hits === 1 ? '' : 's'} reached` : undefined
  return (
    <div className="usage-card usage-tile">
      <div className="usage-label">
        {PLAN_NAME[who]}
        {window ? ` · ${window}` : ''}
      </div>
      {top?.used !== undefined ? (
        <>
          <div className="usage-big" title={learned}>
            {out ? 'Limit reached' : pct(top.used)}
          </div>
          <div className={`plan-bar ahead ${out ? 'out' : (top.ahead ?? top.used) >= WARN ? 'warn' : ''}`} title={top.ahead !== undefined && !out ? `${pct(top.used)} now · ${pct(top.ahead)} ${who === 'chatgpt' ? 'at this rate' : 'by its reset at this rate'}` : undefined}>
            <i style={{ width: pct(top.used) }} />
            {top.ahead !== undefined && top.ahead > top.used && <i className="next" style={{ width: pct(top.ahead - top.used) }} />}
          </div>
          <div className="usage-sub">
            {[out ? (top.fullAt ? `since ${when(top.fullAt)}` : '') : top.fullAt ? `Full by ${when(top.fullAt)} at this rate` : 'Not full at this rate', top.resetsAt ? `resets ${when(top.resetsAt)}` : ''].filter(Boolean).join(' · ')}
          </div>
          {known.length > 1 && <div className="usage-sub">{known.slice(1).map((f) => `${windowName(f.window)} ${pct(f.used ?? 0)}`).join(' · ')}</div>}
        </>
      ) : who === 'chatgpt' ? (
        <>
          <div className="usage-big">{fmt(gpt?.spent ?? 0)}</div>
          <div className="usage-sub">Limit not known until it is reached once</div>
        </>
      ) : (
        <>
          <div className="usage-big">—</div>
          <div className="usage-sub">Shown after Claude Code’s next run</div>
        </>
      )}
    </div>
  )
}

/** What building a project cost: its chats' tokens on both plans, Claude Code's at API prices, and since when it counts. */
function Building({ plans, countedFrom }: { plans: UsagePlan[]; countedFrom?: string }): React.JSX.Element {
  const tokens = plans.reduce((n, p) => n + p.tokens, 0)
  const usd = plans.reduce((n, p) => n + (p.costUsd ?? 0), 0)
  return (
    <div className="usage-card usage-tile">
      <div className="usage-label">Building it</div>
      <div className="usage-big">{tokens ? fmt(tokens) : '—'}</div>
      <div className="usage-sub">{[tokens ? 'tokens' : '', usd ? `${money(usd)} at API prices` : '', countedFrom ? `counted from ${dayLabel(countedFrom)}` : ''].filter(Boolean).join(' · ')}</div>
    </div>
  )
}

/** Work lost: tokens of replies that were stopped, failed, blocked or reworked, as a share of both plans. */
function Lost({ plans, total }: { plans: UsagePlan[]; total: number }): React.JSX.Element {
  const by = new Map<UsageOutcome, number>()
  for (const p of plans) for (const [o, l] of Object.entries(p.lost) as [UsageOutcome, { tokens: number }][]) by.set(o, (by.get(o) ?? 0) + l.tokens)
  const rows = [...by].filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1])
  const lost = rows.reduce((n, [, v]) => n + v, 0)
  return (
    <div className="usage-card usage-tile">
      <div className="usage-label">Lost work</div>
      <div className="usage-big" title={lost ? `${fmt(lost)} of ${fmt(total)} tokens` : undefined}>
        {total ? pct(lost / total) : '—'}
      </div>
      {lost > 0 && (
        <>
          <div className="usage-split">
            {rows.map(([o, n], i) => (
              <i key={o} className={`viz-${i + 1}`} style={{ flexGrow: n }} title={`${OUTCOME[o]} ${fmt(n)}`} />
            ))}
          </div>
          <div className="usage-sub usage-lost">
            {rows.map(([o, n], i) => (
              <span key={o}>
                <span className={`usage-sw viz-${i + 1}`} />
                {OUTCOME[o]} {fmt(n)}
              </span>
            ))}
          </div>
        </>
      )}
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
      <div className="usage-title">
        {PLAN_NAME[plan.who]}
        {plan.tokens > 0 && (
          <span className="usage-count">{[`${pct(plan.cached / plan.tokens)} from cache`, plan.costUsd ? `${money(plan.costUsd)} at API prices` : ''].filter(Boolean).join(' · ')}</span>
        )}
      </div>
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
export function Steps({ name, steps, value, show = fmt }: { name: string; steps: UsagePlan['steps']; value: (x: { tokens: number; calls: number }) => number; show?: (v: number) => string }): React.JSX.Element {
  const max = Math.max(1, ...steps.map(value))
  const every = steps.length > 12 ? Math.ceil(steps.length / 7) : 1
  return (
    <div>
      <div className="usage-label">{name}</div>
      <div className="usage-steps" style={{ gridTemplateColumns: `repeat(${steps.length}, 1fr)` }}>
        {steps.map((x, i) => {
          const v = value(x)
          return (
            <div key={i} className="usage-step" title={`${x.label}: ${show(v)}`}>
              <span className="usage-step-v">{v && steps.length <= 12 ? show(v) : ''}</span>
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

/** At most this many kinds of work get a colour of their own in Runs; the rest share grey. */
const RUN_KINDS = 4

/**
 * A project's runs, costliest first: each chat (its Claude Code runs counted in it, removed chats too) with its cost
 * split by the kind of work, its time, calls, tokens and the share read from cache. A press opens its story under it.
 */
function Runs({ project, days, onOpenChat }: { project: string; days: number; onOpenChat?: (chatId: string) => void }): React.JSX.Element | null {
  const [runs, setRuns] = useState<ProjectRun[] | null>(null)
  const [open, setOpen] = useState<string | null>(null)
  useEffect(() => {
    let live = true
    void api.analysis.project.runs(project, days).then((r) => live && setRuns(r))
    return () => {
      live = false
    }
  }, [project, days])
  if (!runs?.length) return null
  // the kinds of work by their tokens over every run: the biggest keep a colour each, in that order
  const totals = new Map<string, number>()
  for (const r of runs) for (const w of r.work) totals.set(w.label, (totals.get(w.label) ?? 0) + w.tokens)
  const kinds = [...totals].sort((a, b) => b[1] - a[1]).map(([k]) => k)
  const tone = (label: string): string => {
    const i = kinds.indexOf(label)
    return i >= 0 && i < RUN_KINDS ? `viz-${i + 1}` : 'viz-other'
  }
  const max = Math.max(...runs.map((r) => r.costUsd || r.tokens / 1e6))
  const size = (r: ProjectRun): number => r.costUsd || r.tokens / 1e6
  return (
    <div className="usage-card">
      <div className="usage-title">
        Runs <span className="usage-count">{runs.length}</span>
      </div>
      {kinds.length > 1 && (
        <div className="usage-sub usage-lost an-run-key">
          {kinds.slice(0, RUN_KINDS).map((k) => (
            <span key={k}>
              <span className={`usage-sw ${tone(k)}`} />
              {k}
            </span>
          ))}
        </div>
      )}
      <table className="usage-parts an-runs">
        <thead>
          <tr>
            <th>Run</th>
            <th className="bar">Cost</th>
            <th className="n">Time</th>
            <th className="n">Calls</th>
            <th className="n">Tokens</th>
            <th className="n">Cached</th>
          </tr>
        </thead>
        <tbody>
          {runs.map((r) => {
            const shown = open === r.chatId
            return (
              <Fragment key={r.chatId}>
              <tr className={`an-run-row${r.removed ? ' an-off' : ''}${shown ? ' on' : ''}`} onClick={() => setOpen(shown ? null : r.chatId)}>
                <td className="an-run-name" title={r.title}>
                  {r.title}
                </td>
                <td className="bar" title={r.work.map((w) => `${w.label} ${money(w.costUsd)} · ${fmt(w.tokens)} tokens`).join('\n')}>
                  <div className="an-run-cost">
                    <div className="usage-pbar" style={{ width: `${(size(r) / max) * 100}%` }}>
                      {r.work.map((w) => (
                        <i key={w.label} className={tone(w.label)} style={{ flexGrow: w.tokens }} />
                      ))}
                    </div>
                    <span className="n">{r.costUsd ? money(r.costUsd) : '—'}</span>
                  </div>
                </td>
                <td className="n" title={r.slowest ? `slowest ${dur(r.slowest)}` : undefined}>
                  {r.ms ? dur(r.ms) : '—'}
                </td>
                <td className="n">{r.calls.toLocaleString()}</td>
                <td className="n">{fmt(r.tokens)}</td>
                <td className="n">{r.tokens ? pct(r.cached / r.tokens) : '—'}</td>
              </tr>
              {shown && (
                <tr className="an-run-story-row">
                  <td colSpan={6}>
                    <RunStoryPanel project={project} chatId={r.chatId} onOpenChat={!r.removed && onOpenChat ? () => onOpenChat(r.chatId) : undefined} />
                  </td>
                </tr>
              )}
              </Fragment>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}
