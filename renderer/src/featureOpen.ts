import type { BuildStep } from './Build'
import type { FeatureKind } from '../../shared/features'
import { track } from './track'

/**
 * A feature of a chat asked for from the top bar or a project's page (open its brainstorm, its Build at a step, start
 * a workflow in it): kept until that chat is on screen, which then opens or starts it. A chat already on screen hears
 * the ask at once. Asks go to a chat by its id, or to a side's new chat as `new:left` / `new:right`.
 */
/** A brainstorm's two tabs: the user's notes and the research on something like it. */
export type BrainTab = 'notes' | 'research'
export type FeatureAsk = { kind: FeatureKind; step?: BuildStep; tab?: BrainTab }
export const FEATURE_ASKED = 'plotter-feature-asked'
const wanted = new Map<string, FeatureAsk>()

/** again: opened as it was left at the last start, not a use of the feature. */
export function askFeature(key: string, ask: FeatureAsk, again = false): void {
  if (!again) track('use', `feature:${ask.kind}`)
  wanted.set(key, ask)
  window.dispatchEvent(new CustomEvent(FEATURE_ASKED))
}

/** What was asked of this chat, if anything (asked once: taking it clears it). */
export function takeFeature(key: string): FeatureAsk | null {
  const ask = wanted.get(key)
  if (!ask) return null
  wanted.delete(key)
  return ask
}

/** The top bar's pencil and terminal act in the chat being worked in (with its project and folder): asked of a side. */
export type PaneAsk = 'new-chatgpt' | 'new-claude' | 'terminal'
export const PANE_ASKED = 'plotter-pane-asked'
export function askPane(side: 'left' | 'right', ask: PaneAsk): void {
  window.dispatchEvent(new CustomEvent(PANE_ASKED, { detail: { side, ask } }))
}
