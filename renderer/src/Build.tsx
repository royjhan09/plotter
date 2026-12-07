import { lazy, Suspense, useEffect, useMemo, useState } from 'react'
import { gapSize, protoGap, type Flow } from '../../shared/flow'
import type { Prototype } from '../../shared/prototype'
import type { ProtoFocus } from './Prototype'
import type { Sample } from '../../shared/api'

const FlowPanel = lazy(() => import('./Flow').then((m) => ({ default: m.FlowPanel })))
const PrototypePanel = lazy(() => import('./Prototype').then((m) => ({ default: m.PrototypePanel })))
const SamplePanel = lazy(() => import('./Sample').then((m) => ({ default: m.SamplePanel })))

const api = window.plotter
/** Build's two modes: the map (the flow, every screen at once) and the screens (one at a time, to edit or play). */
export type BuildStep = 'flow' | 'prototype'

/** What each step asks Plotter for when the user presses it (sent as their message, so the chat shows it). */
export const BUILD_ASK = {
  research: 'Research this before we build: references, why it works, ideas to make it ours, and what it takes to make.',
  flow: (fromBoard: boolean): string => (fromBoard ? 'Map the flow of this project from the brainstorm.' : 'Map the flow of this project from what we discussed.'),
  fromResearch: 'Map the flow of this project from the research and the ideas I picked.',
  prototype: (fromFlow: boolean): string => (fromFlow ? 'Make the prototype from the flow.' : 'Map the flow of this project, then make the prototype from it.'),
  update: 'Update the prototype to match the flow.',
  /** for Claude Code, once the screens are up to date (or the chat has a playable sample): the real thing, planned first */
  real: 'Build what we made in this chat for real, as a project I can run and publish, from the map, the screens and what we settled.'
}

/**
 * Making something to try, beside the chat, seen two ways (as a design tool's grid and single view): the Map (the flow:
 * every screen as a card showing the screen itself, and the ways between them) and Screens (one screen at a time, to
 * edit or play, picked by name). The flow comes first: Plotter maps it before it makes the screens (a prototype started
 * blank by hand needs none), drawn from the brainstorm and its research when the chat has them. The map offers the
 * screens at its foot, and nothing is made until the user presses it. The screens follow the flow: when the flow has
 * screens or ways they lack, the offer is to update them (only what is missing; the user's own work stays). A playable
 * sample the chat made (one page) shows in Screens; with a drawn prototype too, a Canvas | Playable switch picks which,
 * the newer first.
 */
export function BuildPanel(props: {
  step: BuildStep
  onStep: (s: BuildStep) => void
  /** the chat has a brainstorm to draw from, and ideas picked in its research */
  hasNotes: boolean
  hasPicks: boolean
  flowId: string | null
  protoId: string | null
  /** asks Plotter (as the user's message); busy while a reply is coming */
  onAsk: (text: string) => void
  onBlankPrototype: () => void
  busy: boolean
  full: boolean
  onFull: (on: boolean) => void
  toast: (m: string) => void
  /** the chat's playable sample: with one, the next move is the real build, never a step back to a prototype */
  sample: Sample | null
  /** hands the build to Claude Code (when it can join this chat) */
  onBuildReal?: () => void
}): React.JSX.Element {
  const { step, flowId, protoId, busy } = props
  // the flow and the prototype as they stand, for the steps' state and the update offer
  const [flow, setFlow] = useState<Flow | null>(null)
  const [proto, setProto] = useState<Prototype | null>(null)
  // a card opened on the flow: the prototype opens at its screen
  const [focus, setFocus] = useState<ProtoFocus | null>(null)
  // the Prototype step with both a sample and a drawn prototype: which one shows (the one made or changed last)
  const [playable, setPlayable] = useState(true)
  // every prototype screen has its card on the flow: screens made beyond it are taken in when the panel opens
  useEffect(() => {
    if (flowId && protoId) void window.plotter.flow.adopt(protoId).catch(() => undefined)
  }, [flowId, protoId])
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

  const sample = props.sample
  const sampleAt = sample?.updatedAt ?? 0
  const protoAt = proto?.updatedAt ?? 0
  useEffect(() => setPlayable(sampleAt >= protoAt), [sampleAt, protoAt])
  const showSample = !!sample && (!protoId || playable)
  const screens = flow?.screens.length ?? 0
  const gap = useMemo(() => (flow && proto && flow.screens.length ? gapSize(protoGap(flow, proto)) : 0), [flow, proto])
  const has: Record<BuildStep, number> = { flow: screens, prototype: proto?.screens.length || (sample ? 1 : 0) }
  const MODES: { id: BuildStep; name: string; tip: string }[] = [
    { id: 'flow', name: 'Map', tip: 'Every screen and the ways between them' },
    { id: 'prototype', name: 'Screens', tip: 'One screen at a time, to edit or play' }
  ]

  // the next move, offered at the foot of a step that has enough in it: with a playable sample in the chat, or screens
  // that match the map, the next move is the real build (Claude Code plans it first), never back to a prototype
  const realNext = (!!sample && ((step === 'prototype' && showSample) || (step === 'flow' && screens >= 2 && !protoId))) || (!!protoId && gap === 0)
  const offer: { label: string; ask: () => void } | null =
    realNext
      ? props.onBuildReal
        ? { label: 'Build it for real', ask: props.onBuildReal }
        : null
      : step === 'flow' && screens >= 2 && !protoId
        ? { label: 'Make the screens', ask: () => props.onAsk(BUILD_ASK.prototype(true)) }
        : (step === 'flow' || step === 'prototype') && gap > 0
          ? { label: `Update the screens · ${gap} change${gap === 1 ? '' : 's'}`, ask: () => props.onAsk(BUILD_ASK.update) }
          : null

  return (
    <aside className={`build ${props.full ? 'full' : ''}`} aria-label="Build">
      <nav className="build-modes">
        <span className="build-mode" role="tablist" aria-label="Show">
          {MODES.map((m) => (
            <button key={m.id} role="tab" aria-selected={step === m.id} className={step === m.id ? 'on' : ''} title={m.tip} onClick={() => props.onStep(m.id)}>
              {m.id === 'flow' ? <FlowIcon size={15} /> : <PrototypeIcon size={15} />}
              {m.name}
              {has[m.id] > 0 && <small>{has[m.id]}</small>}
            </button>
          ))}
        </span>
        {step === 'prototype' && sample && protoId && (
          <span className="proto-mode build-switch" role="group" aria-label="Show">
            <button className={playable ? '' : 'on'} aria-pressed={!playable} onClick={() => setPlayable(false)}>
              Canvas
            </button>
            <button className={playable ? 'on' : ''} aria-pressed={playable} onClick={() => setPlayable(true)}>
              Playable
            </button>
          </span>
        )}
      </nav>
      <div className="build-body">
        {step === 'flow' &&
          (flowId ? (
            <Suspense fallback={<div className="flow" />}>
              <FlowPanel key={flowId} id={flowId} proto={proto} full={props.full} onFull={props.onFull} toast={props.toast} onChange={setFlow} onOpen={protoId ? (s) => (setFocus({ flowId: s.id, name: s.name, kind: s.kind === 'game' ? 'game' : 'app', n: (focus?.n ?? 0) + 1 }), props.onStep('prototype')) : undefined} />
            </Suspense>
          ) : (
            <Empty icon={<FlowIcon />} title="Map" action={props.hasPicks ? 'Map the flow from the ideas picked' : props.hasNotes ? 'Map the flow from the brainstorm' : 'Map the flow from the chat'} busy={busy} onAct={() => props.onAsk(props.hasPicks ? BUILD_ASK.fromResearch : BUILD_ASK.flow(props.hasNotes))} />
          ))}
        {step === 'prototype' &&
          (showSample && sample ? (
            <Suspense fallback={<div className="sample" />}>
              <SamplePanel sample={sample} full={props.full} onFull={props.onFull} />
            </Suspense>
          ) : protoId ? (
            <Suspense fallback={<div className="proto" />}>
              <PrototypePanel key={protoId} id={protoId} full={props.full} onFull={props.onFull} toast={props.toast} onChange={setProto} focus={focus} />
            </Suspense>
          ) : (
            <Empty icon={<PrototypeIcon />} title="Screens" action={screens ? 'Make it from the flow' : 'Map the flow, then make it'} busy={busy} onAct={() => props.onAsk(BUILD_ASK.prototype(screens > 0))} more={{ label: 'Start blank', onAct: props.onBlankPrototype }} />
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

/** The flow's mark: screens joined by a way (on its mode, its Empty card and its rows on a project's page). */
export function FlowIcon({ size = 16 }: { size?: number }): React.JSX.Element {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="3" y="3.5" width="8" height="6" rx="1.5" />
      <rect x="13" y="14.5" width="8" height="6" rx="1.5" />
      <path d="M7 9.5v3.5a2 2 0 0 0 2 2h4" />
    </svg>
  )
}

/** The prototype's mark: a screen with play on it. */
export function PrototypeIcon({ size = 16 }: { size?: number }): React.JSX.Element {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="6" y="2.5" width="12" height="19" rx="2.5" />
      <path d="M10.5 9.5v5l4-2.5z" />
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
