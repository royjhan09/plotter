import type { ToolRun } from './api'

/** Runs that keep a card of their own: they open something (a flow, a workflow), show pictures, or failed. */
export const isSolo = (r: ToolRun): boolean => r.kind === 'workflow' || r.kind === 'recipe' || r.kind === 'flow' || r.kind === 'prototype' || r.kind === 'sample' || r.kind === 'research' || r.kind === 'image' || !!r.figures?.length || !!r.error

/** What one kind of run did, in a few words: "Followed 5 skills", "Following brand · 5 skills", "Ran Python ×3". */
function chipLabel(kind: ToolRun['kind'], list: ToolRun[], live: boolean): string {
  const n = list.length
  const last = list[n - 1]!
  if (kind === 'skill') return live ? `Following ${last.output ?? 'a skill'}${n > 1 ? ` · ${n} skills` : ''}` : n === 1 ? `Followed ${last.output ?? 'a skill'}` : `Followed ${n} skills`
  return n === 1 ? last.title : `${last.title} ×${n}`
}

export interface Activity {
  /** The plain runs folded into the row, in order. */
  quiet: ToolRun[]
  /** One chip per kind, in the order the kinds first ran; the kind that ran last is named live while the reply works. */
  chips: { kind: ToolRun['kind']; label: string }[]
}

/** The Activity row for runs side by side in a reply, or null when fewer than two of them are plain activity. */
export function activityOf(runs: ToolRun[], live: boolean): Activity | null {
  const quiet = runs.filter((r) => !isSolo(r))
  if (quiet.length < 2) return null
  const kinds = new Map<ToolRun['kind'], ToolRun[]>()
  for (const r of quiet) kinds.set(r.kind, [...(kinds.get(r.kind) ?? []), r])
  const lastKind = quiet[quiet.length - 1]!.kind
  return { quiet, chips: [...kinds].map(([kind, list]) => ({ kind, label: chipLabel(kind, list, live && kind === lastKind) })) }
}
