import { createContext, useContext, useEffect, useRef, useState } from 'react'
import type { AnalysisMetric, ProjectFix } from '../../shared/api'
import { askTerminal } from '@private/renderer/terminalLink'
import type { Look } from './AnalysisWarnings'
import { metricMove } from './analysisFormat'

const api = window.plotter

/** A project's fixes on its Analysis tab, and how to start one (none outside a project: Plotter's own page). */
interface Fixes {
  list: ProjectFix[]
  cost: { usd: number | null; tries: number } | null
  start: (l: Look, from: number, how?: string) => Promise<void>
  folder: string | null
  onOpenChat?: (chatId: string) => void
}
export const FixContext = createContext<Fixes | null>(null)

const sameMetric = (a: AnalysisMetric, b: AnalysisMetric): boolean => JSON.stringify(a) === JSON.stringify(b)
const working = (f: ProjectFix): boolean => f.state === 'running' || f.state === 'checking'

/** The project's fixes, kept current as they run (Claude Code works on them in main, nobody watching); `onEnded` when one
 * ends, so the figures around it are read again. */
export function useFixes(project: string | undefined, folder: string | null, onOpenChat?: (chatId: string) => void, onEnded?: () => void): Fixes | null {
  const [list, setList] = useState<ProjectFix[]>([])
  const [cost, setCost] = useState<Fixes['cost']>(null)
  const ended = useRef(onEnded)
  ended.current = onEnded
  useEffect(() => {
    if (!project || !folder) return
    let live = true
    void api.analysis.project.fixes(project).then((r) => live && setList(r))
    const off = api.analysis.project.onFix((f) => {
      if (f.projectId !== project) return
      setList((l) => (l.some((x) => x.id === f.id) ? l.map((x) => (x.id === f.id ? f : x)) : [f, ...l]))
      if (!working(f)) ended.current?.()
    })
    return () => {
      live = false
      off()
    }
  }, [project, folder])
  useEffect(() => {
    if (project && folder) void api.analysis.project.fixCost(project).then(setCost)
  }, [project, folder])
  if (!project || !folder) return null
  return {
    list,
    cost,
    folder,
    ...(onOpenChat ? { onOpenChat } : {}),
    start: async (l, from, how) => {
      const f = await api.analysis.project.fix(project, { title: l.title, claim: l.claim, predicted: { ...l.predicted, from }, ...(how ? { how } : {}) })
      setList((x) => [f, ...x.filter((y) => y.id !== f.id)])
    }
  }
}

/**
 * Fix it beside a finding with a figure: asks in place with what a try usually costs, then Claude Code works on it in
 * the project's folder; while it does, the button says so. Nothing starts without the second press.
 */
export function FixIt({ l, from, how, label = 'Fix it' }: { l: Look; from: number; how?: string; label?: string }): React.JSX.Element | null {
  const fixes = useContext(FixContext)
  const [ask, setAsk] = useState(false)
  const [error, setError] = useState('')
  if (!fixes) return null
  const busy = fixes.list.find((f) => working(f) && sameMetric(f.metric, l.predicted.metric))
  if (busy) return <span className="an-muted">Fixing…</span>
  if (!ask)
    return (
      <>
        {error && <span className="an-fix-error">{error}</span>}
        <button className="btn small" onClick={() => (setError(''), setAsk(true))}>
          {label}
        </button>
      </>
    )
  const usd = fixes.cost?.usd
  return (
    <span className="an-fix-ask">
      <span className="an-muted">{usd !== null && usd !== undefined ? `about $${usd < 1 ? usd.toFixed(2) : usd.toFixed(1)} a try, up to ${fixes.cost?.tries}` : `up to ${fixes.cost?.tries ?? ''} tries`}</span>
      <button
        className="btn small primary"
        onClick={() => {
          setAsk(false)
          fixes.start(l, from, how).catch((e: unknown) => setError(e instanceof Error ? e.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '') : String(e)))
        }}
      >
        Fix
      </button>
      <button className="btn small" onClick={() => setAsk(false)}>
        Cancel
      </button>
    </span>
  )
}

/** What a fix came to, in a line: the figure it moved where a check read it, else what its checks said. */
function result(f: ProjectFix): string {
  if (f.state === 'done') return f.after !== undefined ? metricMove(f.metric, f.from, f.after) : (f.note ?? '')
  if (f.state === 'needs') return f.note ?? ''
  if (f.state === 'running') return `try ${f.tries} of ${f.most}`
  return f.state === 'checking' ? 'checking' : ''
}
const HEAD: Record<ProjectFix['state'], string> = { running: 'Fixing', checking: 'Fixing', done: 'Fixed', needs: 'Needs you', undone: 'Undone' }
/** Fixes shown: every one still going or waiting, and the latest few that ended. */
const SHOWN_ENDED = 3

/** The project's fixes over its Analysis sections: Fixing, Fixed with Undo, Needs you; each opens its chat. */
export function FixLines(): React.JSX.Element | null {
  const fixes = useContext(FixContext)
  if (!fixes) return null
  const open = fixes.list.filter((f) => working(f) || f.state === 'needs')
  const ended = fixes.list.filter((f) => f.state === 'done' || f.state === 'undone').slice(0, SHOWN_ENDED)
  const shown = [...open, ...ended]
  if (!shown.length) return null
  const undo = (f: ProjectFix): void => {
    fixes.onOpenChat?.(f.chatId)
    askTerminal({ folder: fixes.folder, command: `git revert --no-edit ${[...(f.commits ?? [])].reverse().join(' ')}` })
  }
  return (
    <ul className="an-fixes">
      {shown.map((f) => (
        <li key={f.id} className={`an-fix ${f.state}`}>
          <span className="an-fix-mark" aria-hidden="true" />
          <span className="an-fix-text">
            <b>{HEAD[f.state]}:</b> {f.title}
            <span className="an-muted" title={f.note}>
              {result(f)}
            </span>
          </span>
          {f.state === 'done' && !!f.commits?.length && (
            <button className="btn small" onClick={() => undo(f)}>
              Undo
            </button>
          )}
          {fixes.onOpenChat && (
            <button className="btn small" onClick={() => fixes.onOpenChat?.(f.chatId)}>
              Open
            </button>
          )}
        </li>
      ))}
    </ul>
  )
}
