import { MapperAvatar, PointedChip } from './mapper'
import { memo, Suspense, useEffect, useRef, useState } from 'react'
import type { ChatKind, ChatMessage, ClaudeCodeStep, HandOff, RoleEntity } from '../../shared/api'
import { onClaudeProgress, withLive } from './ccLive'
import { Markdown } from './LazyMarkdown'
import { badgeFor, sizeLabel } from './attachments'
import { PictureViewer } from './pictures'
import { ClaudeBuddy } from './ClaudeBuddy'
import { ReplyErrorLine } from './SignInAgain'
import { dollars, tokenCount, usageTitle } from './usage'
import { SproutBot } from './SproutBot'
import { RoleBot } from '@private/renderer/RoleBot'
import { MenuIcon } from './PlusMenu'
import { effortLabel } from './Composer'
import { ClaudeTurn } from '@private/renderer/ClaudeCode'
import { memberKey } from '../../shared/mentions'
import { StepDots } from './viz'
import icon from '../../assets/sprout.svg'

function siteName(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '')
  } catch {
    return url
  }
}

/** One message in a chat: the user's bubble, or a reply (Plotter's sprout, or Claude Code's buddy). */
/** 42s, or 1m 12s. */
const secondsLabel = (ms: number): string => {
  const sec = Math.round(ms / 1000)
  return sec < 60 ? `${sec}s` : `${Math.floor(sec / 60)}m ${String(sec % 60).padStart(2, '0')}s`
}

/** A button under a reply that calls one of the chat's AIs out to act on it. */
export interface HandTo {
  who: 'main' | 'mapper' | 'coder'
  label: string
  title: string
  onClick: () => void
  /** For Plotter: the role the chat talks as, if any (its face replaces the sprout). */
  bot?: RoleEntity
}

/** The hand-off buttons, each with the face and colour of the one it calls (Plotter's own look for Plotter). */
function HandButtons({ list }: { list: HandTo[] }): React.JSX.Element | null {
  if (!list.length) return null
  return (
    <>
      {list.map((h) => (
        <button key={h.who} className={`map-this-btn hand-btn hand-${h.who}`} title={h.title} onClick={h.onClick}>
          {h.who === 'mapper' ? <MapperAvatar size={18} /> : h.who === 'coder' ? <ClaudeBuddy size={18} /> : h.bot ? <RoleBot identity={h.bot.identity} replies={h.bot.replies} size={18} /> : <SproutBot size={18} />}
          {h.label}
        </button>
      ))}
    </>
  )
}

/** How long a quiet stretch lasts before the line says Claude Code is thinking rather than showing its last step. */
const QUIET_MS = 20_000

/**
 * Claude Code at work in a Plotter chat: how long so far, what it is doing now (its latest step, or how long it has
 * been thinking), its Log and Stop. Every step stays in its log; only the one under way shows here.
 */
function Working({ since, logId, onStop, onLog }: { since: number; logId?: string; onStop?: (() => void) | undefined; onLog?: () => void }): React.JSX.Element {
  const [now, setNow] = useState(Date.now())
  const [last, setLast] = useState<ClaudeCodeStep | null>(null)
  // Auto effort: what this turn runs at, and why
  const [ran, setRan] = useState<{ effort: string; why: string } | null>(null)
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(t)
  }, [])
  useEffect(() => {
    if (!logId) return
    const latest = (m?: ChatMessage): void => {
      if (m?.cc?.state !== 'running') return
      setLast(m.cc.steps.filter((s) => s.kind !== 'image').at(-1) ?? null)
      if (m.cc.effort) setRan({ effort: m.cc.effort, why: m.cc.effortWhy ?? '' })
    }
    // opened mid-run: the log as it is now, then each update as it comes
    void window.plotter.chats.get(logId).then((c) => c && latest(withLive(c).messages.at(-1)), () => undefined)
    return onClaudeProgress((p) => p.chatId === logId && latest(p.message))
  }, [logId])
  // a command still running is what it is doing; any other step that long ago means it is thinking again
  const quiet = now - (last?.at ?? since)
  const running = last?.kind === 'tool' && /^Run /.test(last.text) && !last.result
  // (before its first step the timer beside it already says how long)
  const doing = running || (last && quiet < QUIET_MS) ? last!.text : quiet < QUIET_MS ? 'Starting' : last ? `Thinking ${secondsLabel(quiet)}` : 'Thinking'
  return (
    <div className="thinking coder-working" role="status">
      <span className="thinking-dot" aria-hidden="true" />
      <span className="thinking-time" {...(ran ? { title: `Auto picked ${effortLabel(ran.effort)} effort: ${ran.why}` } : {})}>
        Building {secondsLabel(Math.max(0, now - since))}
        {ran && <span className="coder-effort"> · {effortLabel(ran.effort)}</span>}
      </span>
      <span className="coder-doing" title={doing}>
        {doing}
      </span>
      {onLog && (
        <button className="link muted coder-log" title="Every step Claude Code has taken so far" onClick={onLog}>
          Log
        </button>
      )}
      {onStop && (
        <button className="link muted coder-stop" onClick={onStop}>
          Stop
        </button>
      )}
    </div>
  )
}

/** A reply still thinking: a live count of how long so far, and the heading of what it is thinking about now. */
function Thinking({ since, thought }: { since: number; thought?: string | null }): React.JSX.Element {
  const [now, setNow] = useState(Date.now())
  useEffect(() => {
    // one tick a second, only while it thinks (gone once the reply writes)
    const t = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(t)
  }, [])
  const ms = Math.max(0, now - since)
  return (
    <div className="thinking" role="status">
      <span className="thinking-dot" aria-hidden="true" />
      <span className="thinking-time">Thinking {secondsLabel(ms)}</span>
      {thought && (
        <span key={thought} className="thinking-what" title={thought}>
          {thought}
        </span>
      )}
    </div>
  )
}

/**
 * One message. Memoised: typing in the message box or a reply streaming in redraws only the messages whose props
 * changed (the chat passes stable callbacks, and what is going on now only to the message being written).
 */
export const Message = memo(MessageView)

/** Opens the app a coding AI built, from its reply: a play mark and the words. */
function OpenApp({ onOpen }: { onOpen: () => void }): React.JSX.Element {
  return (
    <button className="open-app" title="Run what it built: a Godot game in Godot, a web app in the terminal or the browser" onClick={onOpen}>
      <svg viewBox="0 0 24 24" width="12" height="12" aria-hidden="true">
        <path d="M8 5.5v13l10.5-6.5z" fill="currentColor" />
      </svg>
      Open the app
    </button>
  )
}

/** A build plan's card as the chat shows it: proposed (Start building), being built (which step), or replaced. */
export interface PlanView {
  state: 'proposed' | 'building' | 'built' | 'replaced'
  /** While building: the step being worked, counted from 1. */
  step?: number
  onStart?: () => void
  onOpen?: () => void
}

/**
 * The plan Claude Code proposed before building: its steps in order, then the one action that fits where it stands
 * (Start building while it is proposed; once building, which step it is on), and Open for its diagram.
 */
function PlanCard({ steps, title, view }: { steps: string[]; title: string; view: PlanView }): React.JSX.Element {
  const at = view.state === 'building' ? view.step : undefined
  return (
    <div className={`plan-card ${view.state}`}>
      <div className="plan-head">
        <b>{title}</b>
        <span className="plan-count" title={at !== undefined ? `Step ${at} of ${steps.length}` : `${steps.length} steps`}>
          <StepDots steps={steps.map((s, i) => ({ name: s, state: view.state === 'built' || (at !== undefined && i + 1 < at) ? 'done' : at === i + 1 ? 'now' : 'next' }))} />
        </span>
        {view.onOpen && (
          <button className="plan-open" title="Its steps as a diagram, beside the chats" onClick={view.onOpen}>
            Open
          </button>
        )}
      </div>
      <ol className="plan-steps">
        {steps.map((s, i) => (
          <li key={i} className={at !== undefined ? (i + 1 < at ? 'done' : i + 1 === at ? 'now' : '') : view.state === 'built' ? 'done' : ''}>
            {s}
          </li>
        ))}
      </ol>
      <div className="plan-foot">
        {view.state === 'proposed' && view.onStart && (
          <button className="plan-start" title="Claude Code builds step 1; each step is checked by the Overseer, then you" onClick={view.onStart}>
            Start building
          </button>
        )}
        {view.state === 'building' && (
          <span className="plan-state">Building</span>
        )}
        {view.state === 'built' && <span className="plan-state done">Built</span>}
        {view.state === 'replaced' && <span className="plan-state">Replaced by a newer plan</span>}
      </div>
    </div>
  )
}

function MessageView({
  m,
  typing,
  activity,
  thought,
  chatId,
  handTo = [],
  onStop,
  onLog,
  logId,
  side,
  role,
  teamFirst,
  onRetry,
  answer,
  onOpenApp,
  plan
}: {
  m: ChatMessage
  typing: boolean
  activity?: string | null
  /** What the model is thinking about now (its latest thinking summary's heading). */
  thought?: string | null
  /** The chat it is in (a Claude Code reply's Stop button needs it). */
  chatId?: string
  /** The latest reply in a chat with several AIs: a button for each of the others, calling it out to act on this reply. */
  handTo?: HandTo[]
  /** Claude Code at work in a Plotter chat: stop it. */
  onStop?: () => void
  /** Claude Code's reply in a Plotter chat: open its log (every step it took). */
  onLog?: (chatId: string) => void
  /** Claude Code in a Plotter chat: its log chat, where its steps arrive while it works. */
  logId?: string
  /** In split view: sends this reply to the chat beside (which answers it). */
  side?: SideAction
  /** The role this chat talks as: its own look replaces the plain sprout. */
  role?: RoleEntity
  /** In a team chat: whether this message starts a run by its speaker (shows the avatar and name). */
  teamFirst?: boolean
  /** The latest reply failed, stopped or was cut off: ask the same message again. */
  onRetry?: () => void
  /** A reply with an Ask card: undefined while it can be answered, the user's next message once answered, null once the chat moved on. */
  answer?: string | null
  /** A coding AI's finished reply: open the app it built (its folder run as its kind runs). */
  onOpenApp?: () => void
  /** Claude Code's reply that proposed a build plan: where the plan stands, and its actions. */
  plan?: PlanView
}): React.JSX.Element {
  if (m.role === 'user')
    return (
      <div className="msg user" data-msg-id={m.id}>
        {m.attachments && m.attachments.length > 0 && (
          <div className="msg-attachments">
            {m.attachments.map((a) =>
              a.kind === 'image' ? (
                <SentPicture key={a.id} src={a.data} name={a.name} />
              ) : (
                <div key={a.id} className="attach file in-msg">
                  <span className="file-badge">{badgeFor(a)}</span>
                  <span className="file-meta">
                    <span className="file-name">{a.name}</span>
                    <span className="file-size">{sizeLabel(a.size)}</span>
                  </span>
                </div>
              )
            )}
          </div>
        )}
        {m.toSide && <div className="to-side-label">To the chat beside</div>}
        {m.modes && (m.modes.image || m.modes.search || (m.modes.tools?.length ?? 0) > 0) && (
          <div className="msg-modes">
            {m.modes.image && (
              <span className="msg-mode">
                <MenuIcon name="image" /> Image generation
              </span>
            )}
            {m.modes.search && (
              <span className="msg-mode">
                <MenuIcon name="search" /> Web search
              </span>
            )}
            {(m.modes.tools ?? []).map((t) => (
              <span key={t.id} className="msg-mode tool">
                ${t.name.toLowerCase().replace(/\s+/g, '')}
              </span>
            ))}
          </div>
        )}
        {m.from && <HandOffCard from={m.from} />}
        {m.pointed && <PointedChip steps={m.pointed.steps} copy={m.pointed.copy} />}
        {m.text && <div className="bubble">{m.text}</div>}
      </div>
    )
  // Claude Code in a Plotter chat: only its answer, in plain words (its steps are in its log)
  if (m.speaker === 'claude')
    return (
      <div className="msg assistant coder-msg" data-msg-id={m.id}>
        <span className="sprout buddy-avatar">
          <ClaudeBuddy size={30} working={!!m.partial} />
        </span>
        <div className="body">
          <div className="msg-speaker coder">
            <b>Claude Code</b>
          </div>
          {m.partial ? (
            <Working since={m.at} onStop={onStop} {...(logId ? { logId } : {})} {...(logId && onLog ? { onLog: () => onLog(logId) } : {})} />
          ) : (
            <>
              {m.text ? <Markdown text={m.text} streaming={false} /> : null}
              {plan && (m.toolRuns ?? []).filter((r) => r.kind === 'plan' && r.plan).map((r) => <PlanCard key={r.id} steps={r.plan!.steps} title={r.title} view={plan} />)}
              {m.blocked && (
                <div className="coder-blocked">
                  <b>Blocked</b> {m.blocked}
                </div>
              )}
              {m.error && m.error !== 'Stopped.' && <ReplyErrorLine error={m.error} />}
              {m.error === 'Stopped.' && <div className="stopped">Stopped</div>}
              <div className="msg-actions">
                {m.text && (
                  <button title="Copy Claude Code’s answer" onClick={() => void navigator.clipboard.writeText(m.text)}>
                    Copy
                  </button>
                )}
                {m.usage && (
                  <span className="msg-usage" title={usageTitle(m.usage, 'claude')}>
                    {m.usage.costUsd !== undefined ? `≈${dollars(m.usage.costUsd)}` : `${tokenCount(m.usage.input + m.usage.output)} tokens`}
                  </span>
                )}
                {onOpenApp && !m.error && <OpenApp onOpen={onOpenApp} />}
                <HandButtons list={handTo} />
                {m.log && onLog && (
                  <button className="coder-log" title="Every step Claude Code took (files, commands, checks)" onClick={() => onLog(m.log!.chatId)}>
                    Log
                  </button>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    )
  if (m.cc && !(m.speaker && role))
    return (
      <div className="msg assistant claude" data-msg-id={m.id}>
        <span className="sprout buddy-avatar">
          <ClaudeBuddy size={30} working={m.cc.state === 'running'} />
        </span>
        <div className="body">
          <ClaudeTurn m={m} chatId={chatId ?? ''} />
          {m.error && m.error !== 'Stopped.' && <ReplyErrorLine error={m.error} />}
          {m.cc.state !== 'running' && m.text && (
            <div className="msg-actions">
              {side && <SendBeside side={side} m={m} />}
              <button title="Copy Claude Code's answer" onClick={() => void navigator.clipboard.writeText(m.text)}>
                Copy
              </button>
              {onOpenApp && m.cc.state === 'done' && <OpenApp onOpen={onOpenApp} />}
            </div>
          )}
        </div>
      </div>
    )
  return (
    m.speaker && role && m.speaker !== 'workflow' ? (
      <TeamMessage m={m} role={role} typing={typing} activity={activity} first={teamFirst !== false} chatId={chatId ?? ''} />
    ) : (
    <div className={`msg assistant ${m.speaker === 'workflow' ? 'guest-msg' : ''}`} data-msg-id={m.id}>
      {m.speaker === 'workflow' && !role ? <MapperAvatar size={30} working={typing} className="sprout" /> : role ? <RoleBot identity={role.identity} replies={role.replies} size={30} working={typing} className="sprout" /> : <SproutBot size={30} working={typing} className="sprout" />}
      <div className="body">
        {m.speaker === 'workflow' && (
          <div className="msg-speaker guest">
            <b>{role?.name ?? 'Workflow mapper'}</b>
          </div>
        )}
        {m.speaker && role && m.speaker !== 'workflow' && (
          <div className="msg-speaker">
            <b>{role.name}</b>
            {m.speakerTo && <span> → {m.speakerTo === 'you' ? 'You' : m.speakerTo}</span>}
          </div>
        )}
        {/* while it works: how long so far and what it is thinking about; once it writes, how long it thought */}
        {typing && !m.text ? (
          <Thinking since={m.at} thought={thought} />
        ) : (
          m.thoughtMs !== undefined && m.thoughtMs >= 2000 && m.text && <div className="thought">Thought for {secondsLabel(m.thoughtMs)}</div>
        )}
        {typing && activity && (
          <div className="activity">
            <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
              <circle cx="11" cy="11" r="6.5" />
              <path d="m20 20-4.2-4.2" />
            </svg>
            <span className="activity-text">{activity}</span>
          </div>
        )}
        {m.text ? <Markdown text={m.text} streaming={typing} runs={shownRuns(m.toolRuns)} answer={answer} /> : null}
        {m.error && m.error !== 'Stopped.' && <ReplyErrorLine error={m.error} />}
        {m.error === 'Stopped.' && <div className="stopped">Stopped</div>}
        {m.partial && !typing && !m.error && <div className="stopped cut">{onRetry ? 'Cut off before it finished (the app closed or lost the reply).' : 'Cut off before it finished (the app closed or lost the reply). Send your message again to get the rest.'}</div>}
        {!typing && (m.text || onRetry) && (
          <div className="msg-actions">
            {onRetry && (
              <button className="msg-retry" onClick={onRetry} title="Ask the same message again">
                <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7" />
                </svg>
                Try again
              </button>
            )}
            {m.text && <CopyReply text={m.text} />}
            {m.usage && (
              <span className="msg-usage" title={usageTitle(m.usage, 'chatgpt')}>
                {tokenCount(m.usage.input + m.usage.output)} tokens
              </span>
            )}
            {m.sources && m.sources.length > 0 && <Sources sources={m.sources} />}
            {m.text && side && <SendBeside side={side} m={m} />}
            {m.text && <HandButtons list={handTo} />}
          </div>
        )}
      </div>
    </div>
    )
  )
}

/** Copies a reply's text (shown on hover, like the other row tools); says Copied for a moment. */
function CopyReply({ text }: { text: string }): React.JSX.Element {
  const [done, setDone] = useState(false)
  useEffect(() => {
    if (!done) return
    const t = setTimeout(() => setDone(false), 1400)
    return () => clearTimeout(t)
  }, [done])
  return (
    <button className="msg-copy" title="Copy this reply" onClick={() => void navigator.clipboard.writeText(text).then(() => setDone(true))}>
      <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
        {done ? <path d="m5 12 5 5 9-10" /> : <><rect x="9" y="9" width="11" height="11" rx="2" /><path d="M5 15V6a2 2 0 0 1 2-2h9" /></>}
      </svg>
      {done ? 'Copied' : 'Copy'}
    </button>
  )
}

/** Tool cards to show: not the note of which design-kit pieces were reused (older chats saved one). */
const shownRuns = (runs: ChatMessage['toolRuns']): ChatMessage['toolRuns'] => runs?.filter((r) => !(r.kind === 'kit' && r.title === 'Used from your design kit'))

const clock = (t: number): string => new Date(t).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })

/** A team member's message, messenger style: its bot and name on the first of a run, a bubble in its colour, @who it is for. */
function TeamMessage({ m, role, typing, activity, first, chatId }: { m: ChatMessage; role: RoleEntity; typing: boolean; activity?: string | null; first: boolean; chatId: string }): React.JSX.Element {
  const working = typing || m.cc?.state === 'running'
  return (
    <div className={`msg assistant team-msg ${first ? 'first' : ''}`} data-msg-id={m.id} style={{ ['--role' as string]: role.identity.color }}>
      <div className="team-avatar">{first && <RoleBot identity={role.identity} replies={role.replies} size={30} working={working} />}</div>
      <div className="team-col">
        {first && (
          <div className="team-name">
            <b>{role.name}</b>
            {m.cc?.state === 'running' ? <span className="team-typing">is working in the folder…</span> : typing && !m.text ? <span className="team-typing">is typing…</span> : <time>{clock(m.at)}</time>}
          </div>
        )}
        <div className={`team-bubble ${m.cc ? 'cc' : ''}`}>
          {m.speakerTo && m.speakerTo !== 'you' && <span className="team-mention">@{m.speakerTo}</span>}
          {typing && activity && <div className="activity"><span className="activity-text">{activity}</span></div>}
          {m.cc ? (
            // a Claude Code member: what it did (steps folded), then its answer
            <ClaudeTurn m={m} chatId={memberKey(chatId, m.speaker ?? '')} />
          ) : m.text ? (
            <Markdown text={m.text} streaming={typing} runs={shownRuns(m.toolRuns)} />
          ) : typing && !activity ? (
            <span className="dots">
              <i />
              <i />
              <i />
            </span>
          ) : null}
          {m.error && m.error !== 'Stopped.' && <ReplyErrorLine error={m.error} />}
          {m.error === 'Stopped.' && <div className="stopped">Stopped</div>}
          {m.partial && !typing && !m.error && <div className="stopped cut">Cut off before it finished (the app closed or lost the reply). Send your message again to get the rest.</div>}
        </div>
        {!typing && m.sources && m.sources.length > 0 && (
          <div className="msg-actions">
            <Sources sources={m.sources} />
          </div>
        )}
      </div>
    </div>
  )
}


function SentPicture({ src, name }: { src: string; name: string }): React.JSX.Element {
  const thumb = useRef<HTMLButtonElement>(null)
  const [open, setOpen] = useState(false)
  return (
    <>
      <button ref={thumb} className="msg-image" aria-label={`View ${name}`} title={name} onClick={() => setOpen(true)}>
        <img src={src} alt={name} />
      </button>
      {open && (
        <Suspense fallback={null}>
          <PictureViewer src={src} from={() => thumb.current?.getBoundingClientRect() ?? null} onClose={() => setOpen(false)} />
        </Suspense>
      )}
    </>
  )
}

/** A short plain-text preview of a reply, and how many visuals it has (charts, diagrams, mockups). */
function preview(text: string): { excerpt: string; visuals: number } {
  let visuals = 0
  const plain = text
    .replace(/```(chart|mermaid|ui)\b[\s\S]*?(```|$)/g, () => {
      visuals++
      return ' '
    })
    .replace(/```[\s\S]*?(```|$)/g, ' ')
    .replace(/\[\[tool:[^\]]+\]\]/g, '')
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/[#>*_`|~-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  return { excerpt: plain.length > 180 ? `${plain.slice(0, 179)}…` : plain, visuals }
}

/**
 * A ChatGPT reply handed to Claude Code: a card in the message box (with ×) and in the sent message
 * (click to read the whole reply, visuals drawn). Claude Code gets the full reply as context.
 */
export function HandOffCard({ from, onRemove }: { from: HandOff; onRemove?: () => void }): React.JSX.Element {
  const [open, setOpen] = useState(false)
  const { excerpt, visuals } = preview(from.text)
  return (
    <div className={`handoff ${onRemove ? 'in-box' : 'in-msg'} ${open ? 'open' : ''}`}>
      <button className="handoff-head" onClick={() => setOpen(!open)} title={open ? 'Hide the reply' : 'Show the whole reply'}>
        <img src={icon} alt="" className="handoff-icon" />
        <span className="handoff-meta">
          <span className="handoff-label">
            <span className="handoff-from">{from.kind === 'brief' ? 'Project brief from' : from.kind === 'side' ? `Sent by the ${from.sender === 'claude' ? 'Claude Code' : 'ChatGPT'} chat` : from.kind === 'chat' ? 'With the chat so far' : 'Reply from'}</span>
            {from.kind === 'chat' ? <span className="handoff-chip">{from.count === 1 ? '1 message' : `${from.count ?? 0} messages`}</span> : <b>{from.chat}</b>}
            {visuals > 0 && from.kind !== 'chat' && <span className="handoff-chip">{visuals === 1 ? '1 visual' : `${visuals} visuals`}</span>}
          </span>
          {!open && <span className="handoff-excerpt">{excerpt}</span>}
        </span>
      </button>
      {onRemove && (
        <button className="attach-x handoff-x" title="Remove" onClick={onRemove}>
          ×
        </button>
      )}
      {open && (
        <div className="handoff-body">
          <Markdown text={from.text} streaming={false} />
        </div>
      )}
    </div>
  )
}

/** A reply's cited pages: one small pill (the first sites' badges and a count) that opens the list. */
function Sources({ sources }: { sources: { url: string; title: string }[] }): React.JSX.Element {
  const [open, setOpen] = useState(false)
  const sites = [...new Set(sources.map((s) => siteName(s.url)))]
  return (
    <div className="sources">
      <button className={`sources-pill ${open ? 'open' : ''}`} onClick={() => setOpen(!open)} aria-expanded={open}>
        <span className="sources-stack">
          {sites.slice(0, 3).map((site) => (
            <span key={site} className="source-badge">
              {site.slice(0, 1).toUpperCase()}
            </span>
          ))}
        </span>
        Sources · {sources.length}
      </button>
      {open && (
        <div className="sources-list">
          {sources.map((s) => {
            const site = siteName(s.url)
            const titled = !(/^https?:\/\//.test(s.title) || !s.title.trim() || s.title.replace(/^www\./, '') === site)
            return (
              <a key={s.url} className="source" href={s.url} target="_blank" rel="noreferrer" title={s.url}>
                <span className="source-badge">{site.slice(0, 1).toUpperCase()}</span>
                <span className="source-title">{titled ? s.title : site}</span>
                {titled && <span className="source-site">{site}</span>}
              </a>
            )
          })}
        </div>
      )}
    </div>
  )
}

/** The chat beside, for the "Send to …" button on a reply. */
export interface SideAction {
  kind: ChatKind
  /** Which way it is: the arrow points at it. */
  dir: 'left' | 'right'
  send: (m: ChatMessage) => void
}

export const sideName = (k: ChatKind): string => (k === 'claude' ? 'Claude Code' : 'ChatGPT')

/** Sends a reply to the chat beside, at once; shows "Sent" for a moment. */
function SendBeside({ side, m }: { side: SideAction; m: ChatMessage }): React.JSX.Element {
  const [sent, setSent] = useState(false)
  return (
    <button
      className={`send-beside ${side.kind} ${sent ? 'sent' : ''}`}
      title={`Put this reply in the ${sideName(side.kind)} chat’s message box beside, ready to send`}
      disabled={sent}
      onClick={() => {
        side.send(m)
        setSent(true)
        setTimeout(() => setSent(false), 2500)
      }}
    >
      {side.dir === 'left' && <Arrow dir="left" />}
      {sent ? `Added to ${sideName(side.kind)}` : `Send to ${sideName(side.kind)}`}
      {side.dir === 'right' && <Arrow dir="right" />}
    </button>
  )
}

export const Arrow = ({ dir }: { dir: 'left' | 'right' }): React.JSX.Element => (
  <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {dir === 'right' ? <path d="M5 12h14M13 6l6 6-6 6" /> : <path d="M19 12H5M11 6l-6 6 6 6" />}
  </svg>
)
