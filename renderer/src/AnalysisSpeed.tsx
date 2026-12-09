import { useEffect, useState } from 'react'
import type { BudgetCheck, ProjectAnalysisState, SpeedSummary } from '../../shared/api'
import type { AtRest } from './atRest'
import { Steps } from './Analysis'
import type { Look } from './AnalysisWarnings'
import { dayLabel, dur, pageLabel } from './analysisFormat'
import { FixIt } from './AnalysisFix'

const api = window.plotter
/** How long Check at rest watches (the dev readout's span). */
const REST_MS = 3000

/**
 * Analysis › Speed: start-up (from the process's start to the window ready and to its first paint), the long frames
 * by the page they happened on, how long replies and Claude Code turns took, and Check at rest: what the window does
 * over 3 s untouched (frames asked for, animations running, long frames) with Plotter's CPU over the same span.
 */
export function AnalysisSpeed({ days, look, project, budget: startBudget = null, budgetWarned, onChecked }: { days: number; look: (l: Look) => void; project?: string; budget?: ProjectAnalysisState['budget']; /** Its warning already offers Fix it. */ budgetWarned?: boolean; /** Check now kept a new figure. */ onChecked?: () => void }): React.JSX.Element {
  const [s, setS] = useState<SpeedSummary | null>(null)
  const [rest, setRest] = useState<(AtRest & { cpu: number }) | 'checking' | null>(null)
  const [budget, setBudget] = useState<BudgetCheck | 'checking' | null>(startBudget?.last ?? null)
  // the project's figures were read again (a fix ended): show its last check
  useEffect(() => {
    if (startBudget?.last) setBudget(startBudget.last)
  }, [startBudget])
  useEffect(() => {
    let live = true
    void (project ? api.analysis.project.speed(project, days) : api.analysis.speed(days)).then((r) => live && setS(r))
    return () => {
      live = false
    }
  }, [days, project])
  const checkBudget = async (): Promise<void> => {
    if (!project) return
    setBudget('checking')
    setBudget(await api.analysis.project.budget(project))
    onChecked?.()
  }
  const check = async (): Promise<void> => {
    setRest('checking')
    const { measureAtRest } = await import('./atRest')
    const [r, cpu] = await Promise.all([measureAtRest(0, REST_MS), api.analysis.cpu(REST_MS)])
    setRest({ ...r, cpu })
  }
  if (!s) return <div className="page-loading" />

  const frames = s.slow.reduce((n, x) => n + x.frames, 0)
  const worst = s.slow.reduce((w, x) => (x.worst > (w?.worst ?? 0) ? x : w), s.slow[0])
  const maxFrames = Math.max(1, ...s.slow.map((x) => x.frames))
  const busy = rest && rest !== 'checking' && (rest.askedFrames > 0 || rest.running > 0)
  // a web app has no window of its own: its start-up is its first paint
  const start = s.window.n ? s.window : s.paint
  const app = project ? 'the app’s' : 'Plotter’s'
  const over = budget && budget !== 'checking' && 'kb' in budget && budget.kb > budget.budget
  // a page's slow frames, as a finding: the Lab idea, its question, and what Fix it targets
  const slowLook = (x: SpeedSummary['slow'][number]): Look => ({
    title: `No slow frames on ${pageLabel(x.name)}`,
    claim: `${pageLabel(x.name)} had ${x.frames} frames over 50 ms in ${days === 1 ? 'a day' : `${days} days`}, the worst ${Math.round(x.worst)} ms.`,
    predicted: { metric: { kind: 'slow', page: x.name }, to: 0, days, basis: 'The budget: no long task over 50 ms while it is used' },
    ask: `Look into the slow frames on ${app} ${pageLabel(x.name)}: ${x.frames} frames over 50 ms in ${days === 1 ? 'a day' : `the last ${days} days`}, the worst ${Math.round(x.worst)} ms. What makes them slow, and how would you fix it?`
  })
  // a reply, or where only Claude Code worked (a project built by it), its turn
  const reply = s.replies.chatgpt.n || !s.replies.claude.n ? { label: 'A reply', t: s.replies.chatgpt } : { label: 'A Claude Code turn', t: s.replies.claude }

  return (
    <>
      <div className="usage-tiles">
        <div className="usage-card usage-tile">
          <div className="usage-label">Start-up</div>
          <div className="usage-big">{start.n ? dur(start.usual) : '—'}</div>
          <div className="usage-sub">{start.n ? [s.window.n && s.paint.n ? `first paint ${dur(s.paint.usual)}` : '', start.n > 1 ? `slowest ${dur(start.slowest)}` : ''].filter(Boolean).join(' · ') : 'Timed from the next start'}</div>
        </div>
        <div className="usage-card usage-tile">
          <div className="usage-label">Slow frames</div>
          <div className="usage-big">{frames || '—'}</div>
          <div className="usage-sub">{worst ? `worst ${Math.round(worst.worst)} ms, on ${pageLabel(worst.name)}` : ''}</div>
        </div>
        <div className="usage-card usage-tile">
          <div className="usage-label">{reply.label}</div>
          <div className="usage-big">{reply.t.n ? dur(reply.t.usual) : '—'}</div>
          <div className="usage-sub">
            {[reply.t.n > 1 ? `slowest ${dur(reply.t.slowest)}` : '', reply.t === s.replies.chatgpt && s.replies.claude.n ? `a Claude Code turn ${dur(s.replies.claude.usual)}` : ''].filter(Boolean).join(' · ')}
          </div>
        </div>
        {project ? (
          startBudget && (
          <div className="usage-card usage-tile">
            <div className="usage-label">Start code</div>
            {budget && budget !== 'checking' && 'kb' in budget ? (
              <>
                <div className={`usage-big ${over ? 'an-warn' : ''}`}>{budget.kb} kB</div>
                <div className="usage-sub">budget {budget.budget} kB</div>
              </>
            ) : (
              <>
                <div className="usage-big">—</div>
                <div className="usage-sub">{budget && budget !== 'checking' && 'error' in budget ? budget.error : ''}</div>
              </>
            )}
            <span className="an-check">
              <button className="btn small" disabled={budget === 'checking'} onClick={() => void checkBudget()}>
                {budget === 'checking' ? 'Checking…' : 'Check now'}
              </button>
              {over && !budgetWarned && budget && 'kb' in budget && (
                <FixIt
                  l={{
                    title: 'Start code under its budget',
                    claim: `The first screen loads ${budget.kb} kB of script; the budget is ${budget.budget} kB.`,
                    predicted: { metric: { kind: 'startCode' }, to: budget.budget, days, basis: 'The project’s start-code budget (npm run budget)' },
                    ask: `Look into the app’s start code: the first screen loads ${budget.kb} kB of script, over its ${budget.budget} kB budget. What should load only when first used?`
                  }}
                  from={budget.kb}
                />
              )}
            </span>
          </div>
          )
        ) : (
        <div className="usage-card usage-tile">
          <div className="usage-label">At rest</div>
          {rest && rest !== 'checking' ? (
            <>
              <div className={`usage-big ${busy ? 'an-warn' : ''}`}>{busy ? 'Not still' : 'Still'}</div>
              <div className="usage-sub" title={rest.anims.map((a) => `${a.name} on ${a.on} (${a.props})`).join('\n') || undefined}>
                {rest.askedFrames} frames asked · {rest.running} animations · CPU {rest.cpu}%
              </div>
            </>
          ) : (
            <div className="usage-big">—</div>
          )}
          <button className="btn small an-check" disabled={rest === 'checking'} onClick={() => void check()}>
            {rest === 'checking' ? 'Checking…' : 'Check at rest'}
          </button>
        </div>
        )}
      </div>

      <div className="usage-card">
        <div className="usage-title">Slow frames by page</div>
        {s.slow.length ? (
          <ul className="an-bars">
            {s.slow.map((x) => (
              <li key={x.name}>
                <span className="an-bar-name">{pageLabel(x.name)}</span>
                <span className="an-bar">
                  <i style={{ width: `${(x.frames / maxFrames) * 100}%` }} />
                </span>
                <span className="usage-num">{x.frames}</span>
                <span className="an-muted">
                  worst {Math.round(x.worst)} ms
                  <span className="an-row-tool">
                    <button className="btn small" onClick={() => look(slowLook(x))}>
                      Look into this
                    </button>
                    <FixIt l={slowLook(x)} from={Math.round((x.frames * 7) / days)} />
                  </span>
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <div className="usage-empty">No frame over 50 ms in this range</div>
        )}
      </div>

      {s.window.n > 0 && days > 1 && (
        <div className="usage-card">
          <div className="usage-title">Start-up per day</div>
          <Steps name="To the window ready" steps={s.perDay.map((d) => ({ label: dayLabel(d.day), tokens: 0, calls: d.ms }))} value={(x) => x.calls} show={dur} />
        </div>
      )}
    </>
  )
}
