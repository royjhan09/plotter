import { useContext, useEffect, useSyncExternalStore } from 'react'
import { MAPPER_IDENTITY, type ToolRun } from '../../shared/api'
import { costLabel, minutesLabel, readRunSummary } from '../../shared/workflowRun'
import type { WorkflowRunSummary } from '../../shared/workflow'
import { RoleBot } from '@private/renderer/RoleBot'
import { RolesContext } from './roles'
import { useWorkflow } from './sidePanes'

/**
 * The Workflow mapper in a chat, without its diagram: its face, the card its tool leaves in a reply, the steps pointed
 * at for it and the chat that asks it.
 * The diagram (Workflow.tsx) loads the first time one opens.
 */

/**
 * The Workflow mapper's face: its role's bot (the role Plotter ships), the same everywhere it shows (the chat list,
 * its replies, the diagram's header). Without roles in the build: a round leaf-green badge with a little flow.
 */
export function MapperAvatar({ size = 30, working = false, className = '' }: { size?: number; working?: boolean; className?: string }): React.JSX.Element {
  const role = useContext(RolesContext).find((r) => r.builtin === 'workflow-mapper')
  // always the role's face: its look ships with Plotter, so it is right before the roles have loaded
  return <RoleBot identity={role?.identity ?? MAPPER_IDENTITY} replies={role?.replies ?? 0} size={size} working={working} className={className} />
}

/** The card a mapper's tool leaves in its reply: what it drew, and a way to open the diagram. */
export function WorkflowRunCard({ run }: { run: ToolRun }): React.JSX.Element {
  const { open, current } = useWorkflow()
  const sum = readRunSummary(run.output)
  const id = sum.id
  const full = 'steps' in sum ? sum : null
  return (
    <div className={`toolrun workflow ${full ? 'wf-run' : ''}`}>
      <button className="toolrun-head" onClick={() => id && open(id)} disabled={!id || current?.id === id}>
        <span className="toolrun-icon wf-run-icon">
          <MapperAvatar size={16} />
        </span>
        <span className="toolrun-title">{run.title}</span>
        {full?.copy && !run.title.includes(full.copy) && <span className="wf-run-copy">{full.copy}</span>}
        {id && current?.id !== id && <span className="toolrun-toggle">Open diagram</span>}
      </button>
      {full && (full.steps.length > 0 || full.after) && <RunBody sum={full} />}
    </div>
  )
}

/** What one of the mapper's changes did: the steps, then one run's time and cost before → after. */
function RunBody({ sum }: { sum: WorkflowRunSummary }): React.JSX.Element {
  const { before: a, after: b } = sum
  const shift = (x: number, y: number, label: (v: number) => string, icon: string, what: string): React.JSX.Element => {
    const d = y - x
    const same = Math.abs(d) < (what === 'time' ? 1 / 120 : 0.005)
    return (
      <span className={`wf-run-total ${same ? 'same' : d < 0 ? 'save' : 'add'}`} title={same ? `One run's ${what}: no change` : `One run's ${what}: ${label(x)} before, ${label(y)} now`}>
        <i aria-hidden="true">{icon}</i>
        {same ? (
          label(y)
        ) : (
          <>
            <s>{label(x)}</s> → <b>{label(y)}</b>
            <em>
              {d < 0 ? '−' : '+'}
              {label(Math.abs(d))}
            </em>
          </>
        )}
      </span>
    )
  }
  const changed = !!a && !!b && (Math.abs(b.minutes - a.minutes) >= 1 / 120 || Math.abs(b.cost - a.cost) >= 0.005)
  return (
    <div className="wf-run-body">
      {sum.steps.map((st, i) => (
        <div key={i} className={`wf-run-step ${st.fresh ? 'fresh' : ''} ${st.gone ? 'gone' : ''}`}>
          <b>{st.label}</b>
          <span>{st.what}</span>
        </div>
      ))}
      {sum.more > 0 && <div className="wf-run-more">and {sum.more} more</div>}
      {b && (
        <div className="wf-run-totals">
          <span className="wf-run-per">{changed ? 'One run' : a ? 'One run, no change' : 'One run now'}</span>
          {a ? shift(a.minutes, b.minutes, minutesLabel, '⏱', 'time') : <span className="wf-run-total same"><i aria-hidden="true">⏱</i>{minutesLabel(b.minutes)}</span>}
          {a ? shift(a.cost, b.cost, costLabel, '$', 'cost') : <span className="wf-run-total same">{costLabel(b.cost)}</span>}
        </div>
      )}
    </div>
  )
}

/**
 * The chat each workflow is worked on in, while it is open: pressing a stage in the tracker asks the mapper there.
 * (A chat signs in with useWorkflowAsker; with none on screen, the stages are not pressable.)
 */
type Asker = { ask: (text: string) => void; fill: (text: string) => void }

/** Steps the user is pointing at in a workflow's diagram (Point), for the next message to its mapper. */
export interface PointedSteps {
  workflowId: string
  copyId: string
  copyName: string
  steps: { id: string; label: string; num?: number }[]
}
const pointedBy = new Map<string, PointedSteps>()
const pointSubs = new Set<() => void>()
export function setPointed(workflowId: string, p: PointedSteps | null): void {
  if (p && p.steps.length) pointedBy.set(workflowId, p)
  else pointedBy.delete(workflowId)
  pointSubs.forEach((f) => f())
}
/** The steps pointed at in this workflow's diagram (the diagram and its chat both read them). */
export function usePointed(workflowId: string | undefined): PointedSteps | null {
  return useSyncExternalStore(
    (cb) => {
      pointSubs.add(cb)
      return () => {
        pointSubs.delete(cb)
      }
    },
    () => (workflowId ? (pointedBy.get(workflowId) ?? null) : null)
  )
}

/** Point: an arrow over a dashed box (pick things on the diagram for the AI). */
export function PointGlyph({ size = 15 }: { size?: number }): React.JSX.Element {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M4 9V5a1 1 0 0 1 1-1h4M15 4h4a1 1 0 0 1 1 1v4M4 15v4a1 1 0 0 0 1 1h4" strokeDasharray="0" />
      <path d="m12 12 8.5 3.2-3.6 1.4 2.6 2.6-1.4 1.4-2.6-2.6-1.4 3.6Z" fill="currentColor" stroke="none" />
    </svg>
  )
}

/** In the chat's box (and on the sent message): the steps pointed at, with an x to let them go. */
export function PointedChip({ steps, copy, onRemove }: { steps: string[]; copy: string; onRemove?: () => void }): React.JSX.Element {
  return (
    <div className={`pointed-chip ${onRemove ? '' : 'sent'}`} title={`${steps.join('\n')}\n(in ${copy})`}>
      <PointGlyph size={14} />
      <span className="pointed-chip-text">
        <b>{steps.length === 1 ? 'Step' : `${steps.length} steps`}</b> {steps.join(', ')}
      </span>
      <span className="pointed-chip-copy">in {copy}</span>
      {onRemove && (
        <button className="pointed-chip-x" title="Stop pointing at them" aria-label="Stop pointing at these steps" onClick={onRemove}>
          ×
        </button>
      )}
    </div>
  )
}
const askers = new Map<string, Asker>()
/** A chat with the mapper in it: `ask` sends to the mapper, `fill` puts the start of a message in its box for you to finish. */
export function useWorkflowAsker(workflowId: string | undefined, ask: (text: string) => void, fill: (text: string) => void): void {
  useEffect(() => {
    if (!workflowId) return
    const a: Asker = { ask, fill }
    askers.set(workflowId, a)
    return () => {
      if (askers.get(workflowId) === a) askers.delete(workflowId)
    }
  }, [workflowId, ask, fill])
}
/** The chat that asks this workflow's mapper, while one is on screen. */
export const askerOf = (workflowId: string): Asker | undefined => askers.get(workflowId)
