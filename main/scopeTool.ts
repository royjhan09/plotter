import type { LocalTool } from './openai'
import { projectsChanged } from './appEvents'
import { getProject, setProjectScope } from './projects'
import { cleanScope, scopeLine } from '../shared/scope'

/**
 * scope_set: what the user said about who a project is for, whether money moves and what it keeps, recorded from the
 * chat. Kept as guessed until the user confirms it on the project page, unless they stated it plainly; answers not
 * given keep what was there.
 */
export function scopeTool(projectId: string): LocalTool {
  return {
    name: 'scope_set',
    description:
      "Record the project's scope, only what the user said. known: family, friends. metered: each use costs the user (an AI or paid API on their key). out: what they ruled out, a few words each. stated: said plainly, not guessed.",
    parameters: {
      type: 'object',
      properties: {
        who: { type: 'string', enum: ['me', 'known', 'public'] },
        money: { type: 'string', enum: ['free', 'they-pay'] },
        metered: { type: 'boolean' },
        data: { type: 'string', enum: ['none', 'device', 'accounts'] },
        out: { type: 'array', items: { type: 'string' } },
        stated: { type: 'boolean' }
      }
    },
    final: true,
    label: () => 'Noting the scope…',
    run: async (args) => {
      const p = getProject(projectId)
      if (!p) return { output: 'The project is gone.' }
      const had = p.scope ?? {}
      const given = cleanScope(args) ?? {}
      const out = [...new Set([...(had.out ?? []), ...(given.out ?? [])])]
      const next = cleanScope({ ...had, ...given, ...(out.length ? { out } : {}), guessed: args['stated'] !== true })
      const saved = setProjectScope(projectId, next)
      projectsChanged()
      const line = scopeLine(saved.scope, saved.kinds)
      return { output: line || 'Nothing to record.', run: { kind: 'todo', title: 'Noted the scope', output: line } }
    }
  }
}
