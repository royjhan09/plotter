import { useEffect, useRef, useState } from 'react'
import { YOU } from '../../shared/workflowRun'
import type { FollowRun, ProofRules, Workflow, WorkflowNode } from '../../shared/workflow'

const api = window.plotter

/**
 * Following a workflow while doing the work, without what is drawn for it (Follow.tsx, loaded the first time a card
 * shows): the asks to follow, and the run's state for a chat (or a diagram). The run lives beside the map in main
 * (followWorkflow); this keeps a copy that answers at once and is corrected by every 'workflow:run' event.
 */

/** Asks the chat beside a diagram to follow it (the Follow buttons). The chat the workflow belongs to answers first. */
export const FOLLOW_EVENT = 'plotter-follow'
export type FollowAsk = { workflowId: string; copyId?: string; chatId?: string; routeId?: string; claimed: boolean }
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
    if (!ask.claimed) askFollow({ workflowId: ask.workflowId, ...(ask.copyId ? { copyId: ask.copyId } : {}), ...(ask.routeId ? { routeId: ask.routeId } : {}) })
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

/** How each type of proof is checked (Settings): read on first use and whenever the window comes back. */
export function useProofRules(): ProofRules {
  const [rules, setRules] = useState<ProofRules>({})
  useEffect(() => {
    const load = (): void => void api.proofRules.get().then(setRules).catch(() => undefined)
    load()
    window.addEventListener('focus', load)
    return () => window.removeEventListener('focus', load)
  }, [])
  return rules
}

/** The AI roles that work a step (not the user): who answers while it is the step being followed. */
export const stepAiRoles = (n: WorkflowNode | undefined): string[] => (n?.roles ?? []).filter((r) => r !== YOU)

export type FollowAction =
  | { kind: 'way'; edgeId: string }
  | { kind: 'claim' }
  | { kind: 'check' }
  | { kind: 'skip' }
  | { kind: 'do' }
  | { kind: 'off' }
  | { kind: 'note'; text: string }
  | { kind: 'stop' }
  | { kind: 'again' }
  | { kind: 'offer'; offerId: string; take: boolean }
  | { kind: 'good' }
  | { kind: 'notGood'; text: string }
  | { kind: 'retry' }
  /** Cross out the way the step was done (you confirmed it), with why and when it is worth trying again. */
  | { kind: 'cross'; why: string; unless?: string }
  /** A fork with no way left on: ask for another way to be drawn. */
  | { kind: 'another' }
