import type { LocalTool } from './openai'
import { projectsChanged } from './appEvents'
import { getProject, setProjectScope } from './projects'
import { cleanScope, scopeLine } from '../shared/scope'

/**
 * scope_set: what the user said about who a project is for (what it is for, who uses it, how people pay, whether
 * they sign in, what is out), recorded from the chat. Only what they said: answers not given keep what was there.
 */
export function scopeTool(projectId: string): LocalTool {
  return {
    name: 'scope_set',
    description: "Record what the user said about who the project is for; only what they said, never a guess. known: friends, family. out: what they ruled out, a few words each.",
    parameters: {
      type: 'object',
      properties: {
        purpose: { type: 'string', enum: ['fun', 'personal', 'business'] },
        who: { type: 'string', enum: ['me', 'known', 'public'] },
        pay: { type: 'string', enum: ['free', 'once', 'subscription', 'in-app', 'undecided'] },
        signIn: { type: 'boolean' },
        out: { type: 'array', items: { type: 'string' } }
      }
    },
    final: true,
    label: () => 'Noting who it’s for…',
    run: async (args) => {
      const p = getProject(projectId)
      if (!p) return { output: 'The project is gone.' }
      const had = p.scope ?? {}
      const given = cleanScope(args) ?? {}
      const out = [...new Set([...(had.out ?? []), ...(given.out ?? [])])]
      const saved = setProjectScope(projectId, { ...had, ...given, ...(out.length ? { out } : {}) })
      projectsChanged()
      const line = scopeLine(saved.scope, saved.kinds)
      return { output: line || 'Nothing to record.', run: { kind: 'todo', title: 'Noted who it’s for', output: line } }
    }
  }
}
