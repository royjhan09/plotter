import { app } from 'electron'
import { existsSync, mkdirSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { getChat } from './store'
import { writeAtomic } from './files'
import { flowChanged } from './appEvents'
import { joinProject } from './build'
import type { LocalTool } from './openai'
import { boardNote } from '../shared/board'
import { applyFlowOps, compactFlow, flowSum, newFlow, type Flow, type FlowOp, type FlowVersions } from '../shared/flow'

/**
 * A chat's project flow on disk (one JSON file each, under userData/flows): its screens and the ways between them,
 * drawn by Plotter from the brainstorm and changed by hand in the Build panel beside the chat. The prototype is built
 * from it (main/prototype.ts reads it).
 */

const dir = (): string => join(app.getPath('userData'), 'flows')
const fileOf = (id: string): string => join(dir(), `${id.replace(/[^\w-]/g, '')}.json`)

export function getFlow(id: string): Flow | null {
  try {
    return JSON.parse(readFileSync(fileOf(id), 'utf8')) as Flow
  } catch {
    return null
  }
}

export function saveFlow(f: Flow): Flow {
  if (!f?.id || !Array.isArray(f.screens) || !Array.isArray(f.links)) throw new Error('That is not a flow.')
  mkdirSync(dir(), { recursive: true })
  writeAtomic(fileOf(f.id), JSON.stringify(f))
  return f
}

// ── saved versions: each a file of its own (read only when it is brought back), and a small index for the menu ──

const versionsDir = (id: string): string => join(dir(), `${id.replace(/[^\w-]/g, '')}.versions`)
const versionsCache = new Map<string, FlowVersions>()

export function flowVersions(id: string): FlowVersions {
  const hit = versionsCache.get(id)
  if (hit) return hit
  let v: FlowVersions = { list: [], head: null }
  try {
    v = JSON.parse(readFileSync(join(versionsDir(id), 'index.json'), 'utf8')) as FlowVersions
  } catch {
    // none saved yet
  }
  versionsCache.set(id, v)
  return v
}
function writeVersions(id: string, v: FlowVersions): FlowVersions {
  mkdirSync(versionsDir(id), { recursive: true })
  writeAtomic(join(versionsDir(id), 'index.json'), JSON.stringify(v))
  versionsCache.set(id, v)
  return v
}

/** Saves the flow as it is now as a new version (the next number; named, or "Version n"). */
export function saveFlowVersion(id: string, name?: string): FlowVersions {
  const f = getFlow(id)
  if (!f) throw new Error('That flow is gone.')
  const v = flowVersions(id)
  const n = (v.list[v.list.length - 1]?.n ?? 0) + 1
  mkdirSync(versionsDir(id), { recursive: true })
  writeAtomic(join(versionsDir(id), `${n}.json`), JSON.stringify(f))
  const meta = { n, at: Date.now(), name: (name ?? '').trim().slice(0, 60) || `Version ${n}`, screens: f.screens.length, ways: f.links.length }
  return writeVersions(id, { list: [...v.list, meta], head: { n, sum: flowSum(f) } })
}

/**
 * Brings a saved version back as the flow on screen. Unsaved changes are saved first as a version of their own, so
 * going back never loses anything; every version stays. Says what it was before, so the prototype can follow.
 */
export function restoreFlowVersion(id: string, n: number): { flow: Flow; before: Flow; versions: FlowVersions } {
  const cur = getFlow(id)
  if (!cur) throw new Error('That flow is gone.')
  let v = flowVersions(id)
  const meta = v.list.find((x) => x.n === n)
  if (!meta) throw new Error('That version is gone.')
  if (flowSum(cur) !== v.head?.sum) v = saveFlowVersion(id, `Before going back to ${meta.name}`)
  const old = JSON.parse(readFileSync(join(versionsDir(id), `${n}.json`), 'utf8')) as Flow
  const flow = saveFlow({ ...old, id, chatId: cur.chatId, projectId: cur.projectId, createdAt: cur.createdAt, updatedAt: Date.now() } as Flow)
  return { flow, before: cur, versions: writeVersions(id, { ...v, head: { n, sum: flowSum(flow) } }) }
}

export function renameFlowVersion(id: string, n: number, name: string): FlowVersions {
  const v = flowVersions(id)
  const clean = name.trim().slice(0, 60)
  if (!clean) return v
  return writeVersions(id, { ...v, list: v.list.map((x) => (x.n === n ? { ...x, name: clean } : x)) })
}

/** Every flow on disk. */
export function allFlows(): Flow[] {
  if (!existsSync(dir())) return []
  return readdirSync(dir())
    .filter((n) => n.endsWith('.json'))
    .map((n) => getFlow(n.slice(0, -5)))
    .filter((f): f is Flow => !!f)
}

/** A chat's flows, newest first (the Build panel shows the newest). */
export const flowsOf = (chatId: string): Flow[] => allFlows().filter((f) => f.chatId === chatId).sort((a, b) => b.updatedAt - a.updatedAt)

export function createFlow(chatId: string, title?: string): Flow {
  const chat = getChat(chatId)
  return saveFlow(newFlow(title || chat?.title || 'Flow', { chatId, ...(chat?.projectId ? { projectId: chat.projectId } : {}) }))
}

const GUIDE = `The flow is how the project goes: the screens the user meets, what moves them from one to the next, and what happens in between: a game's title → click Play → load the level → level 1 → reach the flag → save progress → level 2, press Esc → pause, lose all health → lives left? → yes → level 1, no → game over → Try again → title; an app's sign-in → tap Continue → check the account → home. It sits beside the chat as a map; the prototype is built from its screens. You draw and change it with flow_edit.
- Draw it from the brainstorm and the conversation: every screen the user will meet (kind "game" for a screen that is played, else "app"), each with a few words on what is on it, and every way between them named by what the user does or what happens (click Play, reach the flag, run out of time). Include the ways back (Resume, Try again, Back) and where the game ends or loops.
- Not everything needs a screen: what happens with none of its own (loading, saving, a check such as lives left?, a reward given, the story moving on) is kind "step", with a few words on what happens; its ways are named by the outcome (yes / no, found / not found). Use a step only where it changes where the user goes or matters to how the project works, not for every small thing.
- Keep it to the screens that matter for trying the idea (about 4–10); name screens plainly.
- Change only what is asked; never remove the user's screens or links unless asked. Names of screens can stand in for ids.
- After drawing it, say in a line or two what the flow is and that they can press Make the prototype when it looks right.`

const SCREEN = { type: 'string', description: 'A screen (its name or id).' }

/** The flow tools for a chat: draw the flow, or change the chat's newest one. */
export function flowTools(chatId: string): LocalTool[] {
  return [
    {
      name: 'flow_edit',
      description: "Draw or change the project's flow beside this chat. ops apply in order: settings (title, start), add_screen, update_screen, remove_screen, link (from, to, action), update_link, unlink.",
      parameters: {
        type: 'object',
        properties: {
          ops: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                op: { type: 'string', enum: ['settings', 'add_screen', 'update_screen', 'remove_screen', 'link', 'update_link', 'unlink'] },
                id: { type: 'string', description: 'add_screen: a short id; update_link and unlink: the link.' },
                screen: SCREEN,
                name: { type: 'string' },
                kind: { type: 'string', enum: ['app', 'game', 'step'], description: 'app: a screen; game: a screen that is played; step: something that happens with no screen (loading, saving, a check).' },
                note: { type: 'string', description: 'What is on the screen (for a step, what happens), in a few words.' },
                title: { type: 'string' },
                start: SCREEN,
                from: SCREEN,
                to: SCREEN,
                action: { type: 'string', description: 'What moves the user on: click Play, reach the flag, lose all health.' }
              },
              required: ['op']
            }
          }
        },
        required: ['ops']
      },
      label: () => 'Drawing the flow…',
      run: async (args) => {
        try {
          const ops = (Array.isArray(args['ops']) ? args['ops'] : []) as FlowOp[]
          const had = flowsOf(chatId)[0]
          // a new one is named by what it is (the project it joins takes the name), never after the chat's first words
          if (!had && !ops.some((o) => o.op === 'settings' && o.title?.trim())) throw new Error("Give the new flow its name first: a settings op with title (what is being made, e.g. the game's name).")
          const f = had ?? createFlow(chatId)
          const next = applyFlowOps(f, ops)
          // a chat that maps a flow is making something: it joins a project (named after it) when it is in none
          const projectId = joinProject(chatId, next.title)
          saveFlow(projectId ? { ...next, projectId } : next)
          flowChanged(next.id, chatId)
          return { output: JSON.stringify({ saved: true, flow: next.id, screens: next.screens.length, links: next.links.length }), run: { kind: 'flow', title: `Flow: ${next.title}`, output: `${next.screens.length} screen${next.screens.length === 1 ? '' : 's'}`, code: next.id } }
        } catch (e) {
          return { output: JSON.stringify({ error: e instanceof Error ? e.message : String(e) }) }
        }
      }
    }
  ]
}

/** What the flow capability gives a reply: the guide, the brainstorm it is drawn from, and the flow as it stands. */
export function flowGuide(chatId: string): string {
  const board = getChat(chatId)?.board
  const f = flowsOf(chatId)[0]
  return [GUIDE, board?.notes.length ? `The brainstorm (the user's own ideas, clustered by theme):\n${boardNote(board)}` : '', f?.screens.length ? `The flow now (the user may have changed it by hand):\n${compactFlow(f)}` : ''].filter(Boolean).join('\n\n')
}
