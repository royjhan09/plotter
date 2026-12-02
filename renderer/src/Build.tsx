import { lazy, Suspense, useEffect, useMemo, useState } from 'react'
import { keptPanelWidth, PanelEdge } from './SplitHandle'
import { BoardIcon, BoardPanel } from './Board'
import { gapSize, protoGap, type Flow } from '../../shared/flow'
import type { Board } from '../../shared/board'
import type { Prototype } from '../../shared/prototype'

const FlowPanel = lazy(() => import('./Flow').then((m) => ({ default: m.FlowPanel })))
const PrototypePanel = lazy(() => import('./Prototype').then((m) => ({ default: m.PrototypePanel })))

const api = window.plotter
export type BuildStep = 'brainstorm' | 'flow' | 'prototype'

/** What each step asks Plotter for when the user presses it (sent as their message, so the chat shows it). */
export const BUILD_ASK = {
  flow: (fromBoard: boolean): string => (fromBoard ? 'Map the flow of this project from the brainstorm.' : 'Map the flow of this project from what we discussed.'),
  prototype: (fromFlow: boolean): string => (fromFlow ? 'Make the prototype from the brainstorm and the flow.' : 'Make the prototype from what we discussed.'),
  update: 'Update the prototype to match the flow.'
}

/**
 * Making something, beside the chat, in three steps that build on each other: Brainstorm (the user's ideas as notes),
 * Flow (the screens and the ways between them, drawn from the notes) and Prototype (built from both). The steps sit
 * in one row at the top (done ones ticked, the open one marked); a step that has enough in it offers the next at its
 * foot, and nothing is made until the user presses it. The prototype follows the flow: when the flow has screens or
 * ways the prototype lacks, the offer is to update it (only what is missing; the user's own work stays).
 */
export function BuildPanel(props: {
  step: BuildStep
  onStep: (s: BuildStep) => void
  board: Board | undefined
  freshNotes: string[]
  onBoard: (next: Board) => void
  onStartBoard: () => void
  onJump: (msgId: string) => void
  flowId: string | null
  protoId: string | null
  /** asks Plotter (as the user's message); busy while a reply is coming */
  onAsk: (text: string) => void
  onBlankPrototype: () => void
  busy: boolean
  full: boolean
  onFull: (on: boolean) => void
  toast: (m: string) => void
}): React.JSX.Element {
  const { step, board, flowId, protoId, busy } = props
  // the flow and the prototype as they stand, for the steps' state and the update offer
  const [flow, setFlow] = useState<Flow | null>(null)
  const [proto, setProto] = useState<Prototype | null>(null)
  useEffect(() => {
    let gone = false
    if (!flowId) setFlow(null)
    else void api.flow.get(flowId).then((f) => !gone && setFlow(f), () => undefined)
    const off = api.flow.onChanged((e) => e.id === flowId && void api.flow.get(e.id).then((f) => !gone && setFlow(f)))
    return () => {
      gone = true
      off()
    }
  }, [flowId, step])
  useEffect(() => {
    let gone = false
    if (!protoId) setProto(null)
    else void api.prototype.get(protoId).then((p) => !gone && setProto(p), () => undefined)
    const off = api.prototype.onChanged((e) => e.id === protoId && void api.prototype.get(e.id).then((p) => !gone && setProto(p)))
    return () => {
      gone = true
      off()
    }
  }, [protoId, step])

  const notes = board?.notes.length ?? 0
  const screens = flow?.screens.length ?? 0
  const gap = useMemo(() => (flow && proto && flow.screens.length ? gapSize(protoGap(flow, proto)) : 0), [flow, proto])
  const has: Record<BuildStep, number> = { brainstorm: notes, flow: screens, prototype: proto?.screens.length ?? 0 }
  const STEPS: { id: BuildStep; name: string }[] = [
    { id: 'brainstorm', name: 'Brainstorm' },
    { id: 'flow', name: 'Flow' },
    { id: 'prototype', name: 'Prototype' }
  ]

  // the next move, offered at the foot of a step that has enough in it
  const offer: { label: string; ask: () => void } | null =
    step === 'brainstorm' && notes >= 3 && !flowId
      ? { label: 'Map the flow', ask: () => props.onAsk(BUILD_ASK.flow(true)) }
      : step === 'flow' && screens >= 2 && !protoId
        ? { label: 'Make the prototype', ask: () => props.onAsk(BUILD_ASK.prototype(true)) }
        : (step === 'flow' || step === 'prototype') && gap > 0
          ? { label: `Update the prototype · ${gap} change${gap === 1 ? '' : 's'}`, ask: () => props.onAsk(BUILD_ASK.update) }
          : null

  return (
    <aside className={`build ${props.full ? 'full' : ''}`} aria-label="Build" style={props.full ? undefined : keptPanelWidth('build')}>
      {!props.full && <PanelEdge kind="build" />}
      <nav className="build-steps" aria-label="Steps">
        {STEPS.map((s, i) => (
          <span key={s.id} className="build-step-wrap">
            {i > 0 && <i className="build-sep" aria-hidden="true">›</i>}
            <button className={`build-step ${step === s.id ? 'on' : ''} ${has[s.id] ? 'done' : ''}`} aria-current={step === s.id ? 'step' : undefined} onClick={() => props.onStep(s.id)}>
              <span className="build-mark" aria-hidden="true">
                {has[s.id] ? '✓' : i + 1}
              </span>
              {s.name}
              {has[s.id] > 0 && <small>{has[s.id]}</small>}
            </button>
          </span>
        ))}
      </nav>
      <div className="build-body">
        {step === 'brainstorm' &&
          (board ? (
            <BoardPanel board={board} fresh={props.freshNotes} onChange={props.onBoard} onJump={props.onJump} />
          ) : (
            <Empty icon={<BoardIcon />} title="Brainstorm" action="Start brainstorming" onAct={props.onStartBoard} />
          ))}
        {step === 'flow' &&
          (flowId ? (
            <Suspense fallback={<div className="flow" />}>
              <FlowPanel key={flowId} id={flowId} proto={proto} full={props.full} onFull={props.onFull} toast={props.toast} onChange={setFlow} />
            </Suspense>
          ) : (
            <Empty icon={<FlowIcon />} title="Flow" action={notes ? 'Map the flow from the brainstorm' : 'Map the flow from the chat'} busy={busy} onAct={() => props.onAsk(BUILD_ASK.flow(notes > 0))} />
          ))}
        {step === 'prototype' &&
          (protoId ? (
            <Suspense fallback={<div className="proto" />}>
              <PrototypePanel key={protoId} id={protoId} full={props.full} onFull={props.onFull} toast={props.toast} onChange={setProto} />
            </Suspense>
          ) : (
            <Empty title="Prototype" action={screens ? 'Make it from the brainstorm and the flow' : 'Make it from the chat'} busy={busy} onAct={() => props.onAsk(BUILD_ASK.prototype(screens > 0))} more={{ label: 'Start blank', onAct: props.onBlankPrototype }} />
          ))}
      </div>
      {offer && (
        <div className="build-offer">
          <button className="build-next" disabled={busy} onClick={offer.ask}>
            {busy ? 'Working…' : offer.label}
            {!busy && <span aria-hidden="true">›</span>}
          </button>
        </div>
      )}
    </aside>
  )
}

/** A step not made yet: its name and the one action that makes it (an Empty card). */
function Empty({ icon, title, action, onAct, busy, more }: { icon?: React.ReactNode; title: string; action: string; onAct: () => void; busy?: boolean; more?: { label: string; onAct: () => void } }): React.JSX.Element {
  return (
    <div className="build-empty">
      {icon && <span className="build-empty-icon">{icon}</span>}
      <b>{title}</b>
      <button className="build-next" disabled={busy} onClick={onAct}>
        {busy ? 'Working…' : action}
      </button>
      {more && (
        <button className="link muted" onClick={more.onAct}>
          {more.label}
        </button>
      )}
    </div>
  )
}

/** The flow's mark: screens joined by a way. */
function FlowIcon(): React.JSX.Element {
  return (
    <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="3" y="3.5" width="8" height="6" rx="1.5" />
      <rect x="13" y="14.5" width="8" height="6" rx="1.5" />
      <path d="M7 9.5v3.5a2 2 0 0 0 2 2h4" />
    </svg>
  )
}

/** The Build button's mark: three steps climbing. */
export function BuildIcon(): React.JSX.Element {
  return (
    <svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="3" y="14" width="5" height="6" rx="1.2" />
      <rect x="9.5" y="9" width="5" height="11" rx="1.2" />
      <rect x="16" y="4" width="5" height="16" rx="1.2" />
    </svg>
  )
}
