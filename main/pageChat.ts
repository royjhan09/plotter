import { ROLE_LINK_KINDS, type Chat, type PageKind, type RoleEntity, type RoleLinkKind, type ToolRun } from '../shared/api'
import type { LocalTool } from './openai'
import { draftRole, suggestRoleKit } from './openai'
import { listChats, saveChat } from './store'
import { listProjects } from './projects'
import { COMPANY, createCompany, firstCompanyId, getCompany, linkRoles, listCompanies, labelLine, placeRole, renameCompany, switchCompany, unlinkRoles } from '@private/main/company'
import { cleanDraft, getRole, listRoles, saveRole } from '@private/main/roles'
import { addIdeas, adoptIdeas } from '@private/main/roleKit'

/**
 * The chat beside a page (public: it is how Plotter uses ChatGPT): it knows which page the user is on, and on the
 * pages it can act on it gets that page's tools, so the user can talk a change through and have it made (on the
 * Company page: companies, roles, the chart, working relations and team chats). Only a chat opened from a page
 * gets these, and only for the page open when the message was sent; it talks a change through and asks before
 * making it.
 */

export const PAGE_NAMES: Record<PageKind, string> = {
  company: 'the Company page (a company: its projects, team chats, the org chart of roles and how they work together)',
  roles: 'the Roles page (the roles: ChatGPT with a job, its skills, plugins and look)',
  market: 'the Market (plugins, skills and abilities)',
  lab: 'the Lab (ideas to try and their tests)',
  kits: 'the Design kits page (design rules, components and brands)',
  settings: 'Settings',
  project: 'a project page (its chats, shared memory and roles)'
}

const card = (title: string, output?: string): Omit<ToolRun, 'id'> => ({ kind: 'page', title, ...(output ? { output } : {}) })
const json = (x: unknown): string => JSON.stringify(x)

/** A role by its name or id (names are what the user says). */
function findRole(nameOrId: unknown): RoleEntity {
  const k = String(nameOrId ?? '').trim().toLowerCase()
  const r = listRoles().find((x) => !x.retired && (x.id === k || x.name.toLowerCase() === k))
  if (!r) throw new Error(`There is no role called "${String(nameOrId)}". Roles: ${listRoles().filter((x) => !x.retired).map((x) => x.name).join(', ') || 'none yet'}.`)
  return r
}

/** What the open company looks like now: enough to talk about it and change it. */
function overview(): string {
  const c = getCompany()
  const first = firstCompanyId()
  const roles = listRoles().filter((r) => !r.retired)
  const name = (id: string): string => (id === 'you' ? 'You' : (getRole(id)?.name ?? '?'))
  return json({
    company: c.name,
    companies: listCompanies().map((x) => x.name),
    roles: roles.map((r) => ({ name: r.name, job: r.tagline || r.purpose.slice(0, 120), reportsTo: r.id in c.reportsTo ? name(c.reportsTo[r.id]!) : 'not on the chart' })),
    relations: (c.links ?? []).map((l) => ({ id: l.id, from: name(l.from), relation: l.label || ROLE_LINK_KINDS[l.kind].label, to: name(l.to) })),
    teamChats: listChats()
      .filter((x) => x.teamMembers?.length && !x.archived && (x.teamCompanyId ?? first) === c.id)
      .map((x) => ({ title: x.title, members: (x.teamMembers ?? []).map(name) })),
    projects: listProjects()
      .filter((p) => (p.companyId ?? first) === c.id)
      .map((p) => p.name),
    prefer: c.prefer ?? 'cost'
  })
}

/** A new role from its name and what it is for: ChatGPT drafts the rest (as on the Roles page), then it is saved. */
async function makeRole(name: string, purpose: string): Promise<RoleEntity> {
  const draft = cleanDraft({ ...(await draftRole({ name, purpose })), name })
  const saved = saveRole(draft)
  // the skills and tools its job needs: linked when the user has them, the rest shown as good to have
  if (saved.ideas?.length) return adoptIdeas(saved.id)
  void suggestRoleKit(saved, { skills: [], tools: [] })
    .then((ideas) => (addIdeas(saved.id, ideas), adoptIdeas(saved.id)))
    .catch(() => undefined)
  return saved
}

const KINDS = Object.keys(ROLE_LINK_KINDS) as RoleLinkKind[]

/** The Company page's tools: look, then change the company with the user's go-ahead. */
function companyTools(model: string): LocalTool[] {
  const tool = (t: Omit<LocalTool, 'label'> & { label?: string }): LocalTool => ({ ...t, label: () => t.label ?? 'Working on your company…' })
  const act = (f: (a: Record<string, unknown>) => Promise<{ output: string; title: string; detail?: string }> | { output: string; title: string; detail?: string }) => async (a: Record<string, unknown>) => {
    try {
      const r = await f(a)
      return { output: r.output, run: card(r.title, r.detail) }
    } catch (e) {
      return { output: json({ error: e instanceof Error ? e.message : String(e) }) }
    }
  }
  return [
    tool({
      name: 'company_overview',
      description: 'The open company now: its roles (and who each reports to), working relations, team chats, projects, and the other companies.',
      parameters: { type: 'object', properties: {} },
      label: 'Looking at your company…',
      run: async () => ({ output: overview() })
    }),
    tool({
      name: 'create_company',
      description: 'Make a new company (for a new idea) and open it. Roles are shared between companies.',
      parameters: { type: 'object', properties: { name: { type: 'string' } }, required: ['name'] },
      run: act((a) => {
        const c = createCompany(String(a['name'] ?? ''))
        return { output: json({ made: c.name }), title: `Made the company “${c.name}”` }
      })
    }),
    tool({
      name: 'open_company',
      description: 'Switch to another of the user’s companies (by name).',
      parameters: { type: 'object', properties: { name: { type: 'string' } }, required: ['name'] },
      run: act((a) => {
        const c = listCompanies().find((x) => x.name.toLowerCase() === String(a['name'] ?? '').trim().toLowerCase())
        if (!c) throw new Error(`No company called "${String(a['name'])}". Companies: ${listCompanies().map((x) => x.name).join(', ')}.`)
        switchCompany(c.id)
        return { output: json({ open: c.name }), title: `Opened “${c.name}”` }
      })
    }),
    tool({
      name: 'rename_company',
      description: 'Rename the open company.',
      parameters: { type: 'object', properties: { name: { type: 'string' } }, required: ['name'] },
      run: act((a) => {
        const c = renameCompany(String(a['name'] ?? ''))
        return { output: json({ renamed: c.name }), title: `Renamed the company “${c.name}”` }
      })
    }),
    tool({
      name: 'create_role',
      description: 'Make a new role: its name and what it is for; its responsibilities, tools and look are drafted from that. Then place it on the chart with place_role.',
      parameters: { type: 'object', properties: { name: { type: 'string' }, purpose: { type: 'string', description: 'What it is for, in a sentence or two.' } }, required: ['name', 'purpose'] },
      label: 'Making the role…',
      run: act(async (a) => {
        const r = await makeRole(String(a['name'] ?? '').slice(0, 60), String(a['purpose'] ?? '').slice(0, 600))
        return { output: json({ made: r.name, tagline: r.tagline, responsibilities: r.responsibilities }), title: `Made the role ${r.name}`, detail: r.tagline }
      })
    }),
    tool({
      name: 'place_role',
      description: 'Put a role on the open company’s chart under someone ("You" or another role’s name), or take it off the chart (reports_to empty).',
      parameters: { type: 'object', properties: { role: { type: 'string' }, reports_to: { type: 'string', description: '"You", a role name, or empty to take it off.' }, line: { type: 'string', description: 'What the line means, e.g. manages, mentors (optional).' } }, required: ['role', 'reports_to'] },
      run: act((a) => {
        const r = findRole(a['role'])
        const to = String(a['reports_to'] ?? '').trim()
        const target = !to ? null : to.toLowerCase() === 'you' ? 'you' : findRole(to).id
        placeRole(r.id, target)
        if (target && a['line']) labelLine(r.id, String(a['line']))
        const who = target === 'you' ? 'you' : target ? getRole(target)?.name : ''
        return { output: json({ placed: r.name, reportsTo: who || 'off the chart' }), title: target ? `${r.name} now reports to ${who}` : `Took ${r.name} off the chart` }
      })
    }),
    tool({
      name: 'link_roles',
      description: `Add a working relation between two roles (beyond who reports to whom). kind: ${KINDS.filter((k) => k !== 'custom').map((k) => `${k} ("${ROLE_LINK_KINDS[k].label}")`).join(', ')}, or custom with label.`,
      parameters: { type: 'object', properties: { from: { type: 'string' }, to: { type: 'string' }, kind: { type: 'string', enum: KINDS }, label: { type: 'string', description: 'Custom: the relation in a few words.' } }, required: ['from', 'to', 'kind'] },
      run: act((a) => {
        const from = findRole(a['from'])
        const to = findRole(a['to'])
        const kind = (KINDS.includes(a['kind'] as RoleLinkKind) ? a['kind'] : 'custom') as RoleLinkKind
        linkRoles({ from: from.id, to: to.id, kind, ...(a['label'] ? { label: String(a['label']) } : {}) })
        const words = (a['label'] as string) || ROLE_LINK_KINDS[kind].label
        return { output: json({ linked: `${from.name} ${words} ${to.name}` }), title: `${from.name} ${words} ${to.name}` }
      })
    }),
    tool({
      name: 'unlink_roles',
      description: 'Remove a working relation (its id from company_overview).',
      parameters: { type: 'object', properties: { id: { type: 'string' } }, required: ['id'] },
      run: act((a) => {
        unlinkRoles(String(a['id'] ?? ''))
        return { output: json({ removed: true }), title: 'Removed a working relation' }
      })
    }),
    tool({
      name: 'start_team_chat',
      description: 'Start a team chat in the open company: several roles working on one purpose, talking to each other. It appears under Team chats, ready for the user to open and send the first message.',
      parameters: { type: 'object', properties: { purpose: { type: 'string' }, members: { type: 'array', items: { type: 'string' }, description: 'Role names (two or more).' } }, required: ['purpose', 'members'] },
      run: act((a) => {
        const members = ((a['members'] as unknown[]) ?? []).map((m) => findRole(m))
        if (members.length < 2) throw new Error('A team chat needs at least two roles.')
        const purpose = String(a['purpose'] ?? '').trim().slice(0, 300)
        if (!purpose) throw new Error('Say what the team chat is for.')
        const now = Date.now()
        const chat: Chat = {
          id: Math.random().toString(36).slice(2, 12),
          title: purpose.slice(0, 60),
          model,
          messages: [],
          createdAt: now,
          updatedAt: now,
          kind: 'chatgpt',
          team: { purpose, members: members.map((m) => m.id), mode: 'tag', companyId: getCompany().id }
        }
        saveChat(chat)
        return { output: json({ started: chat.title, members: members.map((m) => m.name) }), title: `Started the team chat “${chat.title}”`, detail: members.map((m) => m.name).join(' · ') }
      })
    })
  ]
}

/** What the chat gets for the page the user is on: a line saying where they are, and that page's tools (if any). */
export function pageSetup(page: PageKind, model: string): { instructions: string; tools: LocalTool[] } {
  const where = `The user is talking to you from ${PAGE_NAMES[page] ?? page}, beside it on screen. Questions are probably about it.`
  if (page === 'company' && COMPANY)
    return {
      instructions: `${where}
You can change their company with your tools. Start with company_overview. Talk a change through first: say in a few lines what you would make or change (which roles, who reports to whom, which team chats) and ask; make it only once they agree, then say what you did. Make roles the job needs that they do not have (create_role), reuse the ones they have, and keep teams small.`,
      tools: companyTools(model)
    }
  if (page === 'roles' && COMPANY)
    return {
      instructions: `${where}
You can make roles (create_role) and put them on the company's chart (place_role); start with company_overview. Propose first and ask; make it once they agree.`,
      tools: companyTools(model).filter((t) => ['company_overview', 'create_role', 'place_role', 'link_roles'].includes(t.name))
    }
  return { instructions: `${where} You cannot change things on this page yourself yet: say what to click, briefly.`, tools: [] }
}
