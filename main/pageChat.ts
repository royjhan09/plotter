import { ROLE_LINK_KINDS, type Chat, type PageKind, type RoleEntity, type RoleLinkKind, type ToolRun } from '../shared/api'
import type { LocalTool } from './openai'
import { draftRole, suggestRoleKit } from './openai'
import { listChats, saveChat } from './store'
import { listProjects } from './projects'
import { COMPANY, createCompany, firstCompanyId, getCompany, linkRoles, listCompanies, labelLine, placeRole, renameCompany, switchCompany, unlinkRoles } from '@private/main/company'
import { cleanDraft, getRole, listRoles, saveRole } from '@private/main/roles'
import { addIdeas, adoptIdeas } from '@private/main/roleKit'
import { pageActed } from './appEvents'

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
  pixel: 'the Pixel editor (sprites: layers, frames, animation tags; Claude Code draws on them with its pixel tools)',
  assets: 'the Assets page (the asset library: built-in pieces and sounds, and the pictures, sounds, music and voice the user brought in or kept from the AI, each with its area, tags, words and licence)',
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

/** What the chat gets for the page the user is on: a line saying where they are, and everything it can do there. */
export function pageSetup(page: PageKind, model: string): { instructions: string; tools: LocalTool[] } {
  const where = `You are Plotter's agent, talking to the user in a small speech bubble beside ${PAGE_NAMES[page] ?? page}. Questions are probably about it. Keep replies short: a few lines, no headings or tables.`
  const how = `You can do on this page whatever the user can do by hand: look with page_state (it gives the ids), act with page_action. When they ask for something plain (switch this, add that, rename it), just do it and say what you did. When the ask is open (set up a team, reorganise) or the change is big, say in a few lines what you would do and ask first. Always ask before removing or clearing anything. Keys, tokens and signing in stay with the user: say where to do it.`
  const tools = pageTools(page)
  if ((page === 'company' || page === 'roles') && COMPANY) {
    const company = companyTools(model).filter((t) => (page === 'company' ? ['company_overview', 'create_role', 'start_team_chat'] : ['company_overview', 'create_role']).includes(t.name))
    return {
      instructions: `${where}\n${how} Start with company_overview. Make roles the job needs that they do not have (create_role, then place them), reuse the ones they have, and keep teams small.`,
      tools: [...company, editRoleTool(), ...tools]
    }
  }
  return { instructions: `${where}\n${how}`, tools }
}

// ---------------------------------------------------------------- everything the user can do on a page, by the page's own actions

/** The app's actions (the same ones its pages call), handed over when the app starts. */
let actions: Record<string, (...args: never[]) => unknown> = {}
export const registerPageActions = (h: Record<string, (...args: never[]) => unknown>): void => {
  actions = h
}

/**
 * What the chat may do on each page: the page's own actions with their arguments, as the user does them by hand.
 * Keys, tokens and sign-ins stay with the user (no action here takes one).
 */
const PAGE_ACTIONS: Record<PageKind, Record<string, string>> = {
  company: {
    'company:create': '(name) a new company, which opens',
    'company:switchTo': '(companyId) open another company',
    'company:rename': '(name) rename the open company',
    'company:remove': '(companyId) remove a company (not the last); its projects and team chats move to the first',
    'company:place': '(roleId, reportsTo: "you" | roleId | null) put a role on the chart, or take it off with null',
    'company:labelLine': '(roleId, label) what the line to its manager says ("" = manages)',
    'company:link': '({from: roleId, to: roleId, kind: hands-off|reviews|advises|works-with|depends|custom, label?}) a working relation',
    'company:unlink': '(linkId) remove a working relation',
    'company:setPrefer': '("cost" | "speed") what combining roles favours',
    'roles:remove': '(roleId) delete a role',
    'roles:restore': '(roleId) bring back a retired role'
  },
  roles: {
    'roles:remove': '(roleId) delete a role',
    'roles:restore': '(roleId) bring back a retired role',
    'roles:link': '(roleId, kind: skill|plugin|tool, refId, on: boolean) give a role one of the user\'s skills or plugins, or take it away',
    'roles:dismissIdea': '(roleId, ideaName) drop a suggestion',
    'roles:grantWish': '(roleId, tool, give: boolean) give or refuse a tool it asked for',
    'roles:suggestMore': '(roleId) suggest more skills and plugins for its job',
    'company:place': '(roleId, reportsTo: "you" | roleId | null) put a role on the chart'
  },
  market: {
    'plugins:addPopular': '(popularId) add a popular plugin that needs no key (one that needs a key or sign-in: tell the user to add it from its page)',
    'plugins:addFromCatalog': '(kind: skill|plugin, catalogId) add one of Plotter\'s own skills or plugins',
    'plugins:remove': '(pluginId) remove a plugin (its tools and skills go with it)',
    'skills:setEnabled': '(skillId, on: boolean) switch a skill on or off for chats',
    'skills:remove': '(skillId) delete a skill',
    'market:setConnected': '(toolId, on: boolean) switch a tool on or off for chats',
    'market:setApproval': '(toolId, level: ask|read|low|all) when chats must ask before using it',
    'market:remove': '(toolId) remove a tool',
    'plugins:setBuiltinApproval': '(builtinId, level: ask|read|low|all) the same for a built-in tool',
    'images:setOptions': '({model?: modelId, quality?: low|medium|high}) the image model and default quality',
    'images:setOn': '(on: boolean) image generation on or off'
  },
  pixel: {},
  assets: {
    'assets:update': '(assetId, {name?, area?, tags?: [], about?, does?, license?}) rename, re-sort or retag an asset, or record its licence (not built-in ones)',
    'assets:remove': '(assetId) take an asset out of the library, with its file (pieces already placed keep their copy)',
    'assets:organize': '(assetIds) have the AI name and sort them again'
  },
  lab: {
    'lab:add': '({title, claim}) a new idea to test',
    'lab:update': '(ideaId, change) change an idea (title, claim, status)',
    'lab:remove': '(ideaId) delete an idea',
    'lab:run': '(ideaId, {kind: "check"}) run its check',
    'lab:stop': '(ideaId) stop a running test',
    'lab:setCapture': '(on: boolean) whether chats note ideas for the Lab'
  },
  kits: {
    'kits:get': '(kitId) a kit\'s rules, tokens and components',
    'kits:create': '(name, copyFromKitId?) a new kit',
    'kits:update': '(kitId, {name?, description?, tokens?}) rename or retune a kit',
    'kits:remove': '(kitId) delete a kit',
    'kits:setDefault': '(kitId) the kit new projects use',
    'kits:saveRule': '(kitId, {text, category?, id?}) add a rule, or change one (with its id)',
    'kits:removeRule': '(kitId, ruleId) remove a rule',
    'kits:removeComponent': '(kitId, componentId) remove a component',
    'brands:get': '(brandId) a brand\'s tokens and rules',
    'brands:create': '(name, copyFromBrandId?) a new brand',
    'brands:update': '(brandId, {name?, tokens?}) rename or recolour a brand',
    'brands:remove': '(brandId) delete a brand',
    'brands:setDefault': '(brandId) the default brand',
    'brands:saveRule': '(brandId, {text, category?, id?}) add or change a brand rule',
    'brands:removeRule': '(brandId, ruleId) remove a brand rule'
  },
  settings: {
    'features:set': '({webSearch?, memory?, python?, canvas?}: booleans) switch features on or off',
    'memory:remove': '(memoryId) forget one memory',
    'memory:clear': '() forget everything (ask first, it cannot be undone)',
    'connectors:setEnabled': '(google|notion, on: boolean) use a connection in chats or not',
    'connectors:disconnect': '(google|notion) disconnect it',
    'theme:set': '("light" | "dark") the app\'s look',
    'images:setOn': '(on: boolean) image generation on or off'
  },
  project: {
    'projects:rename': '(projectId, name)',
    'projects:remove': '(projectId) delete a project (its chats stay)',
    'projects:addNote': '(projectId, text) a note to its shared memory',
    'projects:editNote': '(projectId, noteId, text)',
    'projects:removeNote': '(projectId, noteId)',
    'projects:setRole': '(projectId, {roleId, tools: [], skillIds?, marketIds?, notes?}) put a role to work in it, or change how',
    'projects:removeRole': '(projectId, roleId)',
    'projects:setKit': '(projectId, kitId | null) its design kit',
    'projects:setBrand': '(projectId, brandId | "none" | null) its brand',
    'projects:recruit': '(projectId) ask the Recruiter for a team',
    'projects:hire': '(projectId, pickIndex) take one of the Recruiter\'s suggested teams'
  }
}

/** What each page shows, read the way the page reads it. */
const PAGE_READS: Record<PageKind, string[]> = {
  company: ['company:get', 'company:list', 'roles:list', 'projects:list'],
  roles: ['roles:list'],
  market: ['plugins:list', 'skills:list', 'market:list', 'plugins:popular', 'plugins:catalog', 'images:status'],
  lab: ['lab:get'],
  pixel: ['pixel:list'],
  assets: ['assets:counts', 'assets:find'],
  kits: ['kits:list', 'brands:list'],
  settings: ['features:get', 'memory:list', 'connectors:list', 'images:status'],
  project: ['projects:list', 'roles:list', 'kits:list', 'brands:list']
}

/** Drops what the chat does not need to see (pictures, file contents, long code) and keeps the rest short. */
const lean = (x: unknown): unknown =>
  JSON.parse(
    JSON.stringify(x, (k, v: unknown) => {
      if (typeof v === 'string' && (v.startsWith('data:') || v.length > 600)) return v.startsWith('data:') ? '[picture]' : `${v.slice(0, 600)}…`
      if (['code', 'body', 'icon', 'logo', 'svg', 'files', 'history', 'messages', 'figures'].includes(k)) return undefined
      return v
    }) ?? 'null'
  ) as unknown

function pageTools(page: PageKind): LocalTool[] {
  const allowed = PAGE_ACTIONS[page] ?? {}
  const names = Object.keys(allowed)
  return [
    {
      name: 'page_state',
      description: 'What is on the page the user is looking at now, with the ids the page actions take.',
      parameters: { type: 'object', properties: {} },
      label: () => 'Looking at the page…',
      run: async () => {
        const out: Record<string, unknown> = {}
        for (const ch of PAGE_READS[page] ?? []) {
          try {
            out[ch] = lean(await (actions[ch] as () => unknown)?.())
          } catch (e) {
            out[ch] = { error: e instanceof Error ? e.message : String(e) }
          }
        }
        return { output: JSON.stringify(out).slice(0, 24000) }
      }
    },
    ...(names.length
      ? [
          {
            name: 'page_action',
            description: `Do something on this page, as the user would by hand. Actions (arguments in order):\n${names.map((n) => `- ${n} ${allowed[n]}`).join('\n')}`,
            parameters: {
              type: 'object',
              properties: { action: { type: 'string', enum: names }, args: { type: 'array', description: 'The arguments, in order.', items: {} } },
              required: ['action', 'args']
            },
            label: (a: Record<string, unknown>) => `${String(a['action'] ?? 'Working').split(':')[1] ?? 'Working'}…`,
            run: async (a: Record<string, unknown>) => {
              const name = String(a['action'] ?? '')
              const fn = actions[name] as ((...x: unknown[]) => unknown) | undefined
              if (!names.includes(name) || !fn) return { output: JSON.stringify({ error: `Not an action on this page: ${name}` }) }
              try {
                const args = (Array.isArray(a['args']) ? a['args'] : []) as unknown[]
                const result = await fn(...args)
                pageActed(name, args)
                return { output: JSON.stringify({ done: name, result: lean(result) }).slice(0, 8000), run: card(`${PAGE_ACTION_TITLE(name)}`, (allowed[name] ?? '').replace(/^\([^)]*\)\s*/, '')) }
              } catch (e) {
                return { output: JSON.stringify({ error: e instanceof Error ? e.message : String(e) }) }
              }
            }
          } satisfies LocalTool
        ]
      : [])
  ]
}

/** An action's name as a card title: "kits:saveRule" → "Save rule (design kit)". */
const PAGE_ACTION_TITLE = (name: string): string => {
  const [area, verb] = name.split(':') as [string, string]
  const words = verb.replace(/([A-Z])/g, ' $1').toLowerCase()
  const where: Record<string, string> = { company: 'company', roles: 'role', plugins: 'Market', skills: 'skill', market: 'Market tool', images: 'images', lab: 'Lab', assets: 'asset', kits: 'design kit', brands: 'brand', features: 'features', memory: 'memory', connectors: 'connection', theme: 'look', projects: 'project' }
  return `${words.charAt(0).toUpperCase()}${words.slice(1)} (${where[area] ?? area})`
}

/** Change a role's fields (its name, job, responsibilities, what it does not do, how it talks, tools, look). */
function editRoleTool(): LocalTool {
  return {
    name: 'edit_role',
    description: 'Change a role: any of name, tagline, purpose, responsibilities (list), boundaries, style, tools (list of: web, python, memory, pictures, kit, connectors, market, project, browser, skills).',
    parameters: {
      type: 'object',
      properties: {
        role: { type: 'string', description: 'Its name or id.' },
        name: { type: 'string' },
        tagline: { type: 'string' },
        purpose: { type: 'string' },
        responsibilities: { type: 'array', items: { type: 'string' } },
        boundaries: { type: 'string' },
        style: { type: 'string' },
        tools: { type: 'array', items: { type: 'string' } }
      },
      required: ['role']
    },
    label: () => 'Changing the role…',
    run: async (a) => {
      try {
        const r = findRole(a['role'])
        const patch: Record<string, unknown> = {}
        for (const k of ['name', 'tagline', 'purpose', 'responsibilities', 'boundaries', 'style', 'tools']) if (a[k] !== undefined) patch[k] = a[k]
        const saved = saveRole({ ...r, ...cleanDraft({ ...r, ...patch }), id: r.id })
        return { output: JSON.stringify({ changed: saved.name, fields: Object.keys(patch) }), run: card(`Changed the role ${saved.name}`, Object.keys(patch).join(', ')) }
      } catch (e) {
        return { output: JSON.stringify({ error: e instanceof Error ? e.message : String(e) }) }
      }
    }
  }
}
