import type { AnalysisWarning, LabPrediction, PlanWho } from '../../shared/api'
import { setFeatures, useFeatures } from './features'
import { when, windowName } from './PlanMeter'
import { FEATURE_INFO } from './settingsRail'
import { bytes, dur, fmt, pageLabel, pct } from './analysisFormat'
import { FixIt } from './AnalysisFix'

const api = window.plotter
const PLAN: Record<PlanWho, string> = { chatgpt: 'ChatGPT plan', claude: 'Claude plan' }

/** The Analysis section each warning belongs to. */
export const WARNING_SECTION: Record<AnalysisWarning['kind'], 'tokens' | 'features' | 'speed' | 'disk'> = { limit: 'tokens', idle: 'features', start: 'speed', caches: 'disk', startCode: 'speed', slow: 'speed' }

/** What Look into this hands on: the Lab idea (with the figure it should move) and the question for a new chat. */
export interface Look {
  title: string
  claim: string
  predicted: Omit<LabPrediction, 'from'>
  ask: string
}

/**
 * Look into this: the finding is saved in the Lab with what it should change (while the Lab is on), measured again
 * there once the change has run, and its question goes into a new chat for the user to send; nothing asks a model.
 */
export function useLook(onNewChat?: (seed?: string) => void): (l: Look) => void {
  const lab = useFeatures().lab
  return (l) => {
    if (lab) void api.lab.add({ title: l.title, claim: l.claim, predicted: l.predicted }).catch(() => undefined)
    onNewChat?.(l.ask)
  }
}

function text(w: AnalysisWarning): string {
  switch (w.kind) {
    case 'limit':
      return `${PLAN[w.who]} · ${windowName(w.window)} fills by ${when(w.fullAt)} at this rate, before it resets ${when(w.resetsAt)}`
    case 'caches':
      return `Caches are ${pct(w.bytes / w.of)} of this copy’s data (${bytes(w.bytes)})`
    case 'idle':
      return `${FEATURE_INFO.find((f) => f.key === w.feature)?.name ?? w.feature} rode on ${w.replies} replies in four weeks and none used it: ${fmt(w.tokens)} tokens`
    case 'start':
      return `Start-up takes ${dur(w.ms)}, over the ${dur(w.budget)} budget`
    case 'startCode':
      return `Start code is ${w.kb} kB, over its ${w.budget} kB budget`
    case 'slow':
      return `${w.frames} slow frames on ${pageLabel(w.page)} this week, the worst ${Math.round(w.worst)} ms`
  }
}

/** A warning with a figure as a finding: its Lab idea, its question, and where Fix it starts from (app: whose it is). */
function findingOf(w: AnalysisWarning, days: number, app: string): { l: Look; from: number } | null {
  switch (w.kind) {
    case 'start':
      return {
        from: w.ms,
        l: {
          title: 'Start-up under its budget',
          claim: `${app} start-up usually takes ${dur(w.ms)}; the performance kit’s budget is ${dur(w.budget)}.`,
          predicted: { metric: { kind: 'start' }, to: w.budget, days, basis: 'The performance kit’s Opens budget' },
          ask: `Look into ${app} start-up: it usually takes ${dur(w.ms)} (the budget is ${dur(w.budget)}). What makes it slow, and how would you bring it under?`
        }
      }
    case 'startCode':
      return {
        from: w.kb,
        l: {
          title: 'Start code under its budget',
          claim: `The first screen loads ${w.kb} kB of script; the budget is ${w.budget} kB.`,
          predicted: { metric: { kind: 'startCode' }, to: w.budget, days, basis: 'The project’s start-code budget (npm run budget)' },
          ask: `Look into ${app} start code: the first screen loads ${w.kb} kB of script, over its ${w.budget} kB budget. What should load only when first used?`
        }
      }
    case 'slow':
      return {
        from: w.frames,
        l: {
          title: `No slow frames on ${pageLabel(w.page)}`,
          claim: `${pageLabel(w.page)} had ${w.frames} frames over 50 ms this week, the worst ${Math.round(w.worst)} ms.`,
          predicted: { metric: { kind: 'slow', page: w.page }, to: 0, days: 7, basis: 'The budget: no long task over 50 ms while it is used' },
          ask: `Look into the slow frames on ${app} ${pageLabel(w.page)}: ${w.frames} frames over 50 ms this week, the worst ${Math.round(w.worst)} ms. What makes them slow, and how would you fix it?`
        }
      }
    default:
      return null
  }
}

/** One section's warnings, each with the action that fits and × to put it away until its figure changes. */
export function Warnings({ list, days, onDismiss, look, project }: { list: AnalysisWarning[]; days: number; onDismiss: (w: AnalysisWarning) => void; look: (l: Look) => void; project?: boolean }): React.JSX.Element | null {
  if (!list.length) return null
  const app = project ? 'the app’s' : 'Plotter’s'
  return (
    <ul className="an-warnings">
      {list.map((w) => (
        <li key={w.id}>
          <span className="an-warn-dot" />
          <span className="an-warn-text">{text(w)}</span>
          {w.kind === 'idle' && (
            <button className="btn small" onClick={() => void setFeatures({ [w.feature]: false }).then(() => onDismiss(w))}>
              Switch off
            </button>
          )}
          {(() => {
            const f = findingOf(w, days, app)
            return (
              f && (
                <>
                  <button className="btn small" onClick={() => look(f.l)}>
                    Look into this
                  </button>
                  <FixIt l={f.l} from={f.from} />
                </>
              )
            )
          })()}
          <button className="icon-btn an-warn-x" title="Put away until it changes" aria-label="Put away until it changes" onClick={() => onDismiss(w)}>
            ×
          </button>
        </li>
      ))}
    </ul>
  )
}
