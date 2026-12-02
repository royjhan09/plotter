import { app } from 'electron'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Todo, TodoFilter } from '../shared/api'
import { writeAtomic } from './store'
import { todosChanged } from './appEvents'

/**
 * To-dos: a schedule for a project or a whole company. One file (userData/todos.json), read once and kept in memory;
 * every change is written atomically and tells the window. A company's list is its own to-dos plus its projects'.
 */

const file = (): string => join(app.getPath('userData'), 'todos.json')
let cache: Todo[] | null = null
const newId = (): string => Math.random().toString(36).slice(2, 10)

function all(): Todo[] {
  if (cache) return cache
  try {
    const raw = JSON.parse(readFileSync(file(), 'utf8')) as unknown
    cache = Array.isArray(raw) ? (raw as Todo[]) : []
  } catch {
    cache = []
  }
  return cache
}

function write(list: Todo[]): void {
  cache = list
  writeAtomic(file(), JSON.stringify(list, null, 2))
  todosChanged()
}

/** The to-dos of a project, or of a company (its own and those of the projects given). */
export function listTodos(f: TodoFilter): Todo[] {
  const projects = new Set(f.projectIds ?? [])
  return all().filter((t) => (f.projectId ? t.projectId === f.projectId : (f.companyId && t.companyId === f.companyId && !t.projectId) || (!!t.projectId && projects.has(t.projectId))))
}

const day = (s: unknown): string | undefined => (typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : undefined)
const time = (s: unknown): string | undefined => (typeof s === 'string' && /^\d{2}:\d{2}$/.test(s) ? s : undefined)
const text = (s: unknown, max: number): string => String(s ?? '').trim().slice(0, max)

/** Adds a to-do (no id) or changes one; empty strings clear notes, due, time and assignee. */
export function saveTodo(patch: Partial<Todo> & { title?: string }, by = 'You'): Todo {
  const list = [...all()]
  const now = Date.now()
  const i = patch.id ? list.findIndex((t) => t.id === patch.id) : -1
  const before = i >= 0 ? list[i]! : null
  const title = patch.title !== undefined ? text(patch.title, 300) : (before?.title ?? '')
  if (!title) throw new Error('A to-do needs a title.')
  const next: Todo = { ...(before ?? { id: newId(), createdAt: now, by }), title, updatedAt: now }
  const opt = <K extends 'notes' | 'due' | 'time' | 'assignee' | 'projectId' | 'companyId' | 'chatId'>(k: K, v: string | undefined): void => {
    if (patch[k] === undefined) return
    if (v) next[k] = v as Todo[K]
    else delete next[k]
  }
  opt('notes', patch.notes !== undefined ? text(patch.notes, 4000) : undefined)
  opt('due', day(patch.due))
  opt('time', time(patch.time))
  opt('assignee', patch.assignee !== undefined ? text(patch.assignee, 60) : undefined)
  opt('projectId', patch.projectId !== undefined ? text(patch.projectId, 60) : undefined)
  opt('companyId', patch.companyId !== undefined ? text(patch.companyId, 60) : undefined)
  opt('chatId', patch.chatId !== undefined ? text(patch.chatId, 60) : undefined)
  if (patch.doneAt !== undefined) {
    if (patch.doneAt) next.doneAt = Number(patch.doneAt) || now
    else delete next.doneAt
  }
  if (i >= 0) list[i] = next
  else list.push(next)
  write(list)
  return next
}

export function removeTodo(id: string): void {
  write(all().filter((t) => t.id !== id))
}

/** A project that is removed takes its to-dos with it. */
export function forgetProjectTodos(projectId: string): void {
  if (all().some((t) => t.projectId === projectId)) write(all().filter((t) => t.projectId !== projectId))
}

// ---------------------------------------------------------------- for chats

/** How a to-do reads to a model, in one line: id, title, due, who, done. */
export const todoLine = (t: Todo, who: (id: string) => string): string =>
  [`${t.id} ${t.title}`, t.due ? `due ${t.due}${t.time ? ` ${t.time}` : ''}` : '', t.assignee ? `for ${who(t.assignee)}` : '', t.doneAt ? 'done' : ''].filter(Boolean).join(' | ')

/** At most this many open to-dos go to a model at once (the soonest first). */
export const TODO_MODEL_CAP = 40
