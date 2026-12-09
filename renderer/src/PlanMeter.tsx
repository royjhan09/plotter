import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import type { PlanUsage, PlanWho, PlanWindow } from '../../shared/api'

const api = window.plotter

// One copy of the plans' usage for every view, kept by the main process's planUsage and pushed when it changes.
let usage: PlanUsage | null = null
const subs = new Set<() => void>()
let stop: (() => void) | null = null
function subscribe(fn: () => void): () => void {
  subs.add(fn)
  if (!stop) {
    stop = api.plan.onChanged((u) => {
      usage = u
      subs.forEach((s) => s())
    })
    void api.plan.usage().then((u) => {
      usage = u
      subs.forEach((s) => s())
    })
  }
  return () => {
    subs.delete(fn)
    if (!subs.size && stop) {
      stop()
      stop = null
    }
  }
}
export const usePlanUsage = (): PlanUsage | null => useSyncExternalStore(subscribe, () => usage)

/** Whether the plan this chat's AI answers on is out for now (the bar over the message box). */
export function planOut(u: PlanUsage | null, who: PlanWho): boolean {
  if (!u) return false
  return who === 'chatgpt' ? !!u.chatgpt.limitAt : u.claude.status === 'rejected'
}

const WINDOW_NAMES: Record<string, string> = {
  five_hour: '5-hour',
  seven_day: 'Weekly',
  seven_day_opus: 'Weekly · Opus',
  seven_day_sonnet: 'Weekly · Sonnet',
  seven_day_oauth_apps: 'Weekly · apps'
}
export const windowName = (k: string): string => WINDOW_NAMES[k] ?? k.replace(/_/g, ' ')
/** A window past its reset time has started again: nothing of it is used that Plotter knows of. */
const usedNow = (w: PlanWindow): number => (w.resetsAt && w.resetsAt < Date.now() ? 0 : Math.min(1, w.used))

export function when(ms: number): string {
  const d = new Date(ms)
  const time = d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
  const today = new Date().toDateString() === d.toDateString()
  return today ? time : `${d.toLocaleDateString([], { weekday: 'short' })} ${time}`
}
function tokens(n: number): string {
  if (n >= 1e6) return `${(n / 1e6).toFixed(1)}M`
  if (n >= 1e3) return `${Math.round(n / 1e3)}k`
  return String(n)
}
function ago(ms: number): string {
  const m = Math.round((Date.now() - ms) / 60_000)
  if (m < 1) return 'just now'
  if (m < 60) return `${m} min ago`
  const h = Math.round(m / 60)
  return h < 48 ? `${h} h ago` : `${Math.round(h / 24)} days ago`
}

/** The ring's fill (0 to 1) and how it reads: plain, nearly out (amber) or out (red). */
function ringOf(u: PlanUsage | null, who: PlanWho): { fill: number; tone: '' | 'warn' | 'out'; known: boolean } {
  if (!u) return { fill: 0, tone: '', known: false }
  if (who === 'chatgpt') return u.chatgpt.limitAt ? { fill: 1, tone: 'out', known: true } : { fill: 0, tone: '', known: false }
  const ws = Object.values(u.claude.windows)
  if (!ws.length) return { fill: 0, tone: '', known: false }
  const fill = Math.max(...ws.map(usedNow))
  const tone = u.claude.status === 'rejected' || fill >= 1 ? 'out' : u.claude.status === 'allowed_warning' || fill >= 0.8 ? 'warn' : ''
  return { fill, tone, known: true }
}

/**
 * Plan meter: how much of the plan this chat's AI answers on is used, as a small ring under the message box (as
 * ChatGPT and Claude Code show theirs). A click opens what is known: Claude's windows with their resets, or for
 * ChatGPT (whose plan sharing reports no usage) whether its limit was hit and what Plotter sent; and its usage page.
 */
export function PlanMeter({ who }: { who: PlanWho }): React.JSX.Element {
  const u = usePlanUsage()
  const [open, setOpen] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const away = (e: MouseEvent): void => {
      if (!box.current?.contains(e.target as Node)) setOpen(false)
    }
    const esc = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', away)
    window.addEventListener('keydown', esc)
    return () => {
      document.removeEventListener('mousedown', away)
      window.removeEventListener('keydown', esc)
    }
  }, [open])

  const ring = ringOf(u, who)
  const name = who === 'chatgpt' ? 'ChatGPT plan' : 'Claude plan'
  const windows = u ? Object.entries(u.claude.windows).sort(([a], [b]) => (a === 'five_hour' ? -1 : b === 'five_hour' ? 1 : a.localeCompare(b))) : []
  const title =
    who === 'chatgpt'
      ? u?.chatgpt.limitAt
        ? `${name}: limit reached at ${when(u.chatgpt.limitAt)}`
        : `${name}: Plotter used ${tokens(u?.chatgpt.spent5h ?? 0)} tokens in the last 5 hours`
      : ring.known
        ? `${name}: ${windows.map(([k, w]) => `${windowName(k)} ${Math.round(usedNow(w) * 100)}%`).join(' · ')}`
        : `${name}: shown after Claude Code’s next run`
  const R = 6.5
  const C = 2 * Math.PI * R

  return (
    <div className="pop-anchor plan-meter" ref={box}>
      <button className={`plan-ring ${ring.tone} ${open ? 'open' : ''}`} title={open ? undefined : title} aria-label={title} onClick={() => setOpen(!open)}>
        <svg viewBox="0 0 18 18" width="18" height="18" aria-hidden="true">
          <circle cx="9" cy="9" r={R} className="plan-track" />
          {ring.fill > 0 && <circle cx="9" cy="9" r={R} className="plan-fill" strokeDasharray={`${Math.max(0.6, ring.fill * C)} ${C}`} transform="rotate(-90 9 9)" />}
        </svg>
      </button>
      {open && (
        <div className="pop right plan-pop">
          <div className="pop-title">{name}</div>
          {who === 'claude' ? (
            windows.length ? (
              windows.map(([k, w]) => {
                const used = usedNow(w)
                const tone = w.status === 'rejected' || used >= 1 ? 'out' : w.status === 'allowed_warning' || used >= 0.8 ? 'warn' : ''
                return (
                  <div className="plan-row" key={k}>
                    <div className="plan-row-head">
                      <span>{windowName(k)}</span>
                      <span className="plan-num">{Math.round(used * 100)}% used</span>
                    </div>
                    <div className={`plan-bar ${tone}`}>
                      <i style={{ transform: `scaleX(${used})` }} />
                    </div>
                    {w.resetsAt && <div className="plan-sub">{w.resetsAt < Date.now() ? 'Reset since' : `Resets ${when(w.resetsAt)}`}</div>}
                  </div>
                )
              })
            ) : (
              <div className="plan-row plan-sub">Shown after Claude Code’s next run</div>
            )
          ) : (
            <>
              {u?.chatgpt.limitAt && (
                <div className="plan-row">
                  <div className="plan-row-head out">
                    <span>Limit reached</span>
                    <span className="plan-num">{when(u.chatgpt.limitAt)}</span>
                  </div>
                </div>
              )}
              <div className="plan-row">
                <div className="plan-row-head">
                  <span>Plotter, last 5 hours</span>
                  <span className="plan-num">{tokens(u?.chatgpt.spent5h ?? 0)} tokens</span>
                </div>
                <div className="plan-row-head">
                  <span>Plotter, last 7 days</span>
                  <span className="plan-num">{tokens(u?.chatgpt.spentWeek ?? 0)} tokens</span>
                </div>
                <div className="plan-sub">ChatGPT doesn’t share how much of the plan is left</div>
              </div>
            </>
          )}
          <div className="plan-foot">
            {who === 'claude' && u?.claude.at ? <span className="plan-sub">As of {ago(u.claude.at)}</span> : <span />}
            <span className="plan-links">
              <button className="link" onClick={() => (setOpen(false), window.dispatchEvent(new Event('plotter-open-usage')))}>
                See usage
              </button>
              <button className="link" onClick={() => void api.plan.open(who)}>
                Manage ↗
              </button>
            </span>
          </div>
        </div>
      )}
    </div>
  )
}
