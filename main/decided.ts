import { applyDecided, decidedNote, type DecidedItem, type DecidedScope, type Decision } from '../shared/decisions'
import type { Chat } from '../shared/api'
import { aboutYou, getChat, readFeatures, setAboutYou } from './store'
import { addProjectDecisions, getProject } from './projects'
import { projectsChanged } from './appEvents'

/**
 * The Decided lists a chat shares with others: About you (every chat) and its project's (every chat in the project).
 * A chat's own list stays in the chat file, written by the window with the chat.
 */

/** A list from the window, kept to what a decision holds. */
export function cleanDecisions(list: unknown, scope: DecidedScope): Decision[] {
  const pre = scope === 'you' ? 'y' : scope === 'project' ? 'p' : 'd'
  return (Array.isArray(list) ? list : [])
    .filter((d): d is Record<string, unknown> => !!d && typeof d === 'object' && typeof d['id'] === 'string' && d['id'].startsWith(pre) && typeof d['text'] === 'string' && !!d['text'].trim())
    .map((d) => {
      const s = (k: string, n: number): string | undefined => (typeof d[k] === 'string' && (d[k] as string).trim() ? (d[k] as string).trim().slice(0, n) : undefined)
      const out: Decision = { id: String(d['id']).slice(0, 12), topic: s('topic', 40) ?? 'Other', text: s('text', 300)!, at: typeof d['at'] === 'number' ? d['at'] : Date.now(), by: d['by'] === 'you' ? 'you' : 'chat' }
      for (const k of ['why', 'was', 'msgId', 'chatId'] as const) {
        const v = s(k, k === 'was' ? 300 : 200)
        if (v) out[k] = v
      }
      return out
    })
    .slice(-200)
}

/** Puts a reply's decisions for About you and the chat's project in their lists; returns both lists now and the ids it added or changed. */
export function applyShared(chatId: string, items: { you?: DecidedItem[]; project?: DecidedItem[] }, msgId: string): { you: Decision[]; project?: Decision[]; fresh: string[] } {
  const chat = getChat(chatId)
  const now = Date.now()
  const fresh: string[] = []
  let you = aboutYou()
  if (items.you?.length && readFeatures().memory) {
    const r = applyDecided(you, items.you, msgId || undefined, now, 'you', chatId)
    you = setAboutYou(r.list)
    fresh.push(...r.fresh)
  }
  const project = getProject(chat?.projectId)
  if (!project) return { you, fresh }
  if (!items.project?.length) return { you, project: project.decisions ?? [], fresh }
  const r = addProjectDecisions(project.id, items.project, msgId || undefined, chatId)
  projectsChanged()
  fresh.push(...r.fresh)
  return { you, project: r.project.decisions ?? [], fresh }
}

/** What a chat's model reads of what was decided: About you (when Plotter remembers the user), its project's list and its own. */
export function decidedFor(chat: Pick<Chat, 'projectId' | 'decisions'> | null | undefined, withYou: boolean): string {
  const project = getProject(chat?.projectId)
  return decidedNote({
    ...(withYou ? { you: aboutYou() } : {}),
    ...(project ? { project: project.decisions ?? [], projectName: project.name } : {}),
    ...(chat?.decisions?.length ? { chat: chat.decisions } : {})
  })
}
