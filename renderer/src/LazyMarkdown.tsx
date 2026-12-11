import { lazy, Suspense } from 'react'
import type { ToolRun } from '../../shared/api'
import { plainOf } from '../../shared/plainText'

/**
 * Replies drawn as rich Markdown, loaded after the first screen: the renderer brings KaTeX, highlight.js, marked and
 * DOMPurify (most of the code a chat needs), which the empty start screen does not. warmMarkdown() fetches it while
 * the app is idle, so the first chat opened usually has it already; if not, the text shows plain for that moment.
 */
const load = (): Promise<typeof import('./Markdown')> => import('./Markdown')
const Real = lazy(() => load().then((m) => ({ default: m.Markdown })))

export function Markdown(p: { text: string; streaming?: boolean; runs?: ToolRun[]; answer?: string | null }): React.JSX.Element {
  return (
    <Suspense fallback={<div className="md md-plain">{plainOf(p.text)}</div>}>
      <Real {...p} />
    </Suspense>
  )
}

let warmed = false
/** Fetches the reply renderer once the app is idle (after the first screen is up). */
export function warmMarkdown(): void {
  if (warmed) return
  warmed = true
  const go = (): void => void load()
  if ('requestIdleCallback' in window) requestIdleCallback(go, { timeout: 3000 })
  else setTimeout(go, 1500)
}
