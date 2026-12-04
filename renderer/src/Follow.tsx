import { useEffect, useRef, useState } from 'react'
import type { RoleEntity } from '../../shared/api'
import { copyOf, firstStep, waysOut, wayLabel, YOU, type FollowRun, type Workflow, type WorkflowCopy, type WorkflowNode } from '../../shared/workflow'
import { RoleBot } from '@private/renderer/RoleBot'
import { SproutBot } from './SproutBot'

const api = window.plotter

/**
 * Following a workflow while doing the work: the run's state for a chat (or a diagram), the Next step card under the
 * chat, and the faces of who works a step. The run lives beside the map in main (followWorkflow); this keeps a copy
 * that answers at once and is corrected by every 'workflow:run' event.
 */

/** Asks the chat beside a diagram to follow it (the Follow buttons). The chat the workflow belongs to answers first. */
export const FOLLOW_EVENT = 'plotter-follow'
export type FollowAsk = { workflowId: string; copyId?: string; chatId?: string; claimed: boolean }
let pending: FollowAsk | null = null
export function askFollow(d: Omit<FollowAsk, 'claimed'>): void {
  const ask: FollowAsk = { ...d, claimed: false }
  window.dispatchEvent(new CustomEvent<FollowAsk>(FOLLOW_EVENT, { detail: ask }))
  if (!ask.chatId) return
  // its chat may still be opening: it takes the ask when it loads, or any chat on screen does after a moment
  pending = ask
  window.setTimeout(() => {
    if (pending !== ask) return
    pending = null
    if (!ask.claimed) askFollow({ workflowId: ask.workflowId, ...(ask.copyId ? { copyId: ask.copyId } : {}) })
  }, 1500)
}
/** A chat that just opened takes a Follow meant for it. */
export function takePendingFollow(chatId: string | undefined): FollowAsk | null {
  const a = pending
  if (!a || !chatId || a.chatId !== chatId || a.claimed) return null
  a.claimed = true
  pending = null
  return a
}

/** A run and its workflow, kept current. Pass a run id to follow that run, or a copy id for the latest unfinished run on it. */
export function useFollowRun(workflowId: string | undefined, pick: { runId?: string; copyId?: string }): {
  wf: Workflow | null
  run: FollowRun | null
  setRun: (r: FollowRun) => void
  runRef: React.MutableRefObject<FollowRun | null>
  wfRef: React.MutableRefObject<Workflow | null>
} {
  const [wf, setWf] = useState<Workflow | null>(null)
  const [run, setRunState] = useState<FollowRun | null>(null)
  const runRef = useRef<FollowRun | null>(null)
  const wfRef = useRef<Workflow | null>(null)
  const setRun = (r: FollowRun | null): void => {
    runRef.current = r
    setRunState(r)
  }
  const { runId, copyId } = pick
  useEffect(() => {
    if (!workflowId) {
      wfRef.current = null
      setWf(null)
      setRun(null)
      return undefined
    }
    const matches = (r: FollowRun): boolean => (runId ? r.id === runId : r.copyId === copyId && !r.endedAt)
    let live = true
    const load = (): void =>
      void api.workflow.get(workflowId).then((w) => {
        if (!live) return
        wfRef.current = w
        setWf(w)
        setRun([...(w?.runs ?? [])].reverse().find(matches) ?? null)
      })
    load()
    const offRun = api.workflow.onRun((e) => {
      if (e.workflowId !== workflowId) return
      if (matches(e.run) || runRef.current?.id === e.run.id) setRun(e.run.endedAt && !runId ? null : e.run)
    })
    const offOps = api.workflow.onOps((e) => e.workflowId === workflowId && load())
    return () => {
      live = false
      offRun()
      offOps()
    }
  }, [workflowId, runId, copyId])
  return { wf, run, setRun, runRef, wfRef }
}

/** Who works a step, as faces: the user's roles, You for a step done by hand, Plotter when nobody is set. */
export function StepFaces({ n, roles, size = 18, plotter = true }: { n: WorkflowNode; roles: RoleEntity[]; size?: number; plotter?: boolean }): React.JSX.Element | null {
  const ids = n.roles ?? []
  if (!ids.length && !plotter) return null
  return (
    <span className="step-faces">
      {ids.map((id) => {
        if (id === YOU)
          return (
            <span key={id} className="step-face you" title="You, by hand" style={{ width: size, height: size }}>
              You
            </span>
          )
        const r = roles.find((x) => x.id === id)
        return r ? (
          <span key={id} className="step-face" title={r.name}>
            <RoleBot identity={r.identity} replies={r.replies} size={size} />
          </span>
        ) : null
      })}
      {!ids.length && (
        <span className="step-face" title="Plotter">
          <SproutBot size={size} />
        </span>
      )}
    </span>
  )
}

/** The AI roles that work a step (not the user): who answers while it is the step being followed. */
export const stepAiRoles = (n: WorkflowNode | undefined): string[] => (n?.roles ?? []).filter((r) => r !== YOU)

export type FollowAction = { kind: 'way'; edgeId: string } | { kind: 'done' } | { kind: 'skip' } | { kind: 'do' } | { kind: 'off' } | { kind: 'note'; text: string } | { kind: 'stop' } | { kind: 'again' }

/** The step being followed, under the chat: who does it, its tips, and the choices at this point as chips. */
export function NextStep({ wf, run, roles, busy, onAct }: { wf: Workflow; run: FollowRun; roles: RoleEntity[]; busy: boolean; onAct: (a: FollowAction) => void }): React.JSX.Element | null {
  const [noting, setNoting] = useState(false)
  const [note, setNote] = useState('')
  const c: WorkflowCopy | undefined = copyOf(wf, run.copyId)
  if (!c) return null
  const node = run.at ? c.nodes.find((n) => n.id === run.at) : undefined
  const counted = c.nodes.filter((n) => n.kind !== 'start' && n.kind !== 'end')
  const doneCount = counted.filter((n) => run.steps[n.id]?.state === 'done' || run.steps[n.id]?.state === 'skipped').length
  const ai = stepAiRoles(node)
  const lead = ai.length ? roles.find((r) => r.id === ai[0]) : undefined
  const byHand = !!node && (node.roles?.includes(YOU) || node.kind === 'manual') && !ai.length
  if (!node)
    return (
      <div className="follow-card done">
        <span className="follow-check" aria-hidden="true">
          ✓
        </span>
        <span className="follow-step">
          <b>{wf.title}</b>
          <span className="follow-count">Finished · {doneCount} steps</span>
        </span>
        <button className="btn small" disabled={busy} onClick={() => onAct({ kind: 'again' })}>
          Go again
        </button>
        <button className="link muted" onClick={() => onAct({ kind: 'stop' })}>
          Close
        </button>
      </div>
    )
  const ways = waysOut(c, node.id)
  const tips = node.tips ?? []
  return (
    <div className="follow-card" style={lead ? { ['--role' as string]: lead.identity.color } : undefined}>
      <div className="follow-head">
        <StepFaces n={node} roles={roles} size={24} />
        <span className="follow-step">
          <span className="follow-count" title={wf.title}>
            Step {Math.min(doneCount + 1, counted.length)} of {counted.length}
          </span>
          <b>{node.label}</b>
        </span>
        <button className="canvas-btn close" title="Stop following" aria-label="Stop following" onClick={() => onAct({ kind: 'stop' })}>
          ×
        </button>
      </div>
      {tips.length > 0 && (
        <details className="follow-tips">
          <summary>{tips.length === 1 ? '1 tip' : `${tips.length} tips`}</summary>
          <ul>
            {tips.map((t, i) => (
              <li key={i}>
                {t.text}
                {t.when && <span className="follow-tip-when"> · when {t.when}</span>}
                {t.source && (
                  <a className="follow-tip-src" href={t.source.url} target="_blank" rel="noreferrer">
                    {t.source.title}
                  </a>
                )}
              </li>
            ))}
          </ul>
        </details>
      )}
      <div className="follow-chips">
        {!byHand && (
          <button className="btn small primary" disabled={busy} title={`${lead?.name ?? 'Plotter'} does this step`} onClick={() => onAct({ kind: 'do' })}>
            Do it
          </button>
        )}
        {ways.length > 1 ? (
          ways.map((w) => (
            <button key={w.edge.id} className="follow-chip" disabled={busy} title={w.edge.tradeoff ? `Gives up: ${w.edge.tradeoff}` : `On to "${w.to.label}"`} onClick={() => onAct({ kind: 'way', edgeId: w.edge.id })}>
              {wayLabel(w)}
            </button>
          ))
        ) : (
          <button className={`follow-chip ${byHand ? 'main' : ''}`} disabled={busy} onClick={() => onAct({ kind: 'done' })}>
            Done
          </button>
        )}
        <button className="follow-chip quiet" disabled={busy} onClick={() => onAct({ kind: 'skip' })}>
          Skip
        </button>
        <button className="follow-chip quiet" disabled={busy} onClick={() => onAct({ kind: 'off' })}>
          Something else
        </button>
        <button className="follow-chip quiet" onClick={() => setNoting(!noting)}>
          Add a note
        </button>
      </div>
      {noting && (
        <input
          className="follow-note-in"
          autoFocus
          placeholder={`A note on "${node.label}"`}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Escape') setNoting(false)
            if (e.key !== 'Enter' || !note.trim()) return
            onAct({ kind: 'note', text: note.trim() })
            setNote('')
            setNoting(false)
          }}
        />
      )}
    </div>
  )
}

/** Where a new run starts, for a copy (nothing to follow when it has no steps). */
export const canFollow = (c: WorkflowCopy | undefined): boolean => !!c && !!firstStep(c) && c.nodes.some((n) => n.kind !== 'start' && n.kind !== 'end')
