import type { PluginInfo, SkillInfo } from '../shared/api'
import { BUILD_KINDS, isKeepKind, type BuildKind, type IdeaBecomes, type KeepKind } from '../shared/kinds'
import type { LocalTool } from './openai'
import { enabledSkills, getSkill, listSkills, readSkillFile, recordSkillUse } from '@private/main/skills'
import { SKILL_PICK, runSkillPick } from '@private/main/skillSave'
import { IDEA_BUILT, runIdeaBuilt, whatTheUserHas } from '@private/main/ideaTools'
import { keepSpec, LIBRARY_FIND, runFind, runKeep } from '@private/main/intake'
import { getChat } from './store'
import { plannerTools, workflowsForSkill } from './workflowLookup'
import { researchBrief, researchSaveTool } from './research'
import { listPlugins, savePlugin } from '@private/main/plugins'
import { listRoles } from '@private/main/roles'
import { listMarket } from '@private/main/market'
import { deeperChat, linkStudy, runStudyTool, studyBrief, studyToolSpecs } from '@private/main/studies'
import { methodTools } from '@private/main/studyMethods'
import { capabilitySpecs, foundNote, piecesByName, runWorkflowSave, WORKFLOW_SAVE } from '@private/main/capability'

/**
 * Skills in ChatGPT chats (public: it is how Plotter uses ChatGPT; the skills themselves are kept in the private
 * Market). As in ChatGPT, the model always sees each enabled skill's name and description (one short list,
 * which changes only when skills do, so it stays cached) and opens a skill when a job matches: open_skill gives
 * its instructions and file list; read_skill_file reads a reference or script when a step needs it. Opening
 * skill-creator or plugin-creator adds the tool that saves what was made (so those tools cost nothing otherwise).
 */

const MAX_LISTED = 40

/**
 * Methods that do one job for different kinds of thing, listed as one line, each by the kind it is for: a line each
 * was about 230 characters on every round of every chat, and a chat opens at most one of them.
 */
const SKILL_FAMILIES: { job: string; members: Record<string, string>; end?: string }[] = [
  { job: 'Design guidelines, before designing or building screens', members: { 'design-ui': 'look, layout', 'design-ux': 'behaviour, motion', 'design-copy': 'words', brand: 'colours, type, logo, voice' }, end: 'Open those the work needs.' },
  { job: 'Making something faster, measured before and after (when it runs slow, or before a release)', members: { 'game-speed': 'a game', 'web-speed': 'a website or web app', 'mobile-speed': 'a phone app', 'service-speed': 'a server, API or AI feature' } },
  { job: 'Studying something as a plan for the user’s own', members: { 'study-game': 'a game', 'study-website': 'a site or web app', 'study-app': 'an installed or phone app' } },
  {
    job: 'Taking apart a build the user may change (their own, open-source, or with mod support; a plugin of theirs for that kind of build comes first)',
    members: { 'study-own-build': 'recover the project behind it', 'decompile-build': 'a native program back to source that compiles the same', 'mod-game': 'change a game, with Claude Code making each change' }
  }
]

/**
 * Plotter's built-in skills as the list gives them, written for the model (their descriptions are shown to the user, and
 * the list cut them at 260 characters mid-word); skills the user can edit keep their own description.
 */
const SKILL_BRIEFS: Record<string, string> = {
  performance: 'budgets and rules for fast apps: when writing or changing app code',
  'skill-creator': 'make or edit a skill with the user, or explain skills',
  'plugin-creator': "make or edit a plugin (the user's tools and skills bundled, with prompts to try)",
  'learn-from-source': 'read a video, page or a list of them, talk through what is worth taking, keep what the user agrees to: when they share a source (a video, channel, article) or ask what to take from it; a game, app or site to make their own is a study'
}

/** A description as the list gives it: at most 260 characters, ended at a sentence (else a word), never mid-word. */
export function clip(text: string, max = 260): string {
  const t = text.replace(/\s+/g, ' ').trim()
  if (t.length <= max) return t
  const cut = t.slice(0, max)
  const sentence = cut.lastIndexOf('. ')
  return sentence > max / 2 ? cut.slice(0, sentence + 1) : `${cut.slice(0, cut.lastIndexOf(' '))}…`
}

/** The skills list: one line a skill, a family of methods on one line where two or more of it are listed. */
function skillLines(skills: SkillInfo[]): string[] {
  const names = new Set(skills.map((s) => s.name))
  const grouped = SKILL_FAMILIES.filter((f) => Object.keys(f.members).filter((n) => names.has(n)).length > 1)
  const done = new Set<(typeof SKILL_FAMILIES)[number]>()
  const out: string[] = []
  for (const s of skills) {
    const family = grouped.find((f) => s.name in f.members)
    if (!family) out.push(`- ${s.name}: ${((s.source === 'builtin' || s.source === 'kit') && SKILL_BRIEFS[s.name]) || clip(s.description)}`)
    else if (!done.has(family)) {
      done.add(family)
      const members = Object.entries(family.members).filter(([n]) => names.has(n))
      out.push(`- ${family.job}: ${members.map(([n, what]) => `${n} (${what})`).join(', ')}. ${family.end ?? 'Open the one that fits.'}`)
    }
  }
  return out
}

export const SKILLS_INTRO = (skills: SkillInfo[]): string =>
  `Skills (the user's guidelines and methods): open with open_skill before the work one is for, and follow it unasked; a method's other files: read_skill_file when a step needs one (scripts: run_python).
${skillLines(skills.slice(0, MAX_LISTED)).join('\n')}${skills.length > MAX_LISTED ? `\n(and ${skills.length - MAX_LISTED} more: open_skill works with any skill name)` : ''}`

/** A tool that comes with a skill (skill_pick, idea_mark_built), as a chat gets it when it opens the skill. */
export const knowHowTool = (spec: { name: string; description: string; parameters: Record<string, unknown> }, run: (args: Record<string, unknown>, chatId?: string) => { output: string; card?: { title: string; output: string } }, chatId: string | undefined, label: string): LocalTool => ({
  name: spec.name,
  description: spec.description,
  parameters: spec.parameters,
  final: true,
  label: () => label,
  run: async (args) => {
    const out = run(args, chatId)
    return { output: out.output, ...(out.card ? { run: { kind: 'skill' as const, title: out.card.title, output: out.card.output } } : {}) }
  }
})

/**
 * library_keep, as a chat gets it: only the kinds this chat may keep (a kit skill: lines; the learning skill: every kind
 * a chat can keep, and suggestions to build), so the tool stays small. Its answer ends the reply when it was written.
 */
/** library_find: what the user's libraries hold that fits (the libraries capability, and skills that keep things). */
export const findTool = (): LocalTool => ({ ...LIBRARY_FIND, label: () => 'Looking through your libraries…', run: async (a) => ({ output: runFind(a) }) })

export const keepTool = (kinds: KeepKind[], chatId: string | undefined, build: BuildKind[] = []): LocalTool => ({
  ...keepSpec(kinds, build),
  final: true,
  ends: true,
  label: () => 'Keeping it in your libraries…',
  run: async (args) => {
    const out = await runKeep(args, { by: 'ChatGPT', ...(chatId ? { chatId } : {}) })
    return { output: out.output, ...(out.say ? { say: out.say } : {}), ...(out.card ? { run: { kind: 'skill' as const, title: out.card.title, output: out.card.output } } : {}) }
  }
})

/** The tools the get-capability method brings: tool_search (outside tools for a need) and capability_propose (the recipe, as a card). */
function capabilityTools(chatId: string | undefined): LocalTool[] {
  return capabilitySpecs().map((t) => ({
    name: t.spec.name,
    description: t.spec.description,
    parameters: t.spec.parameters,
    ...(t.final ? { final: true } : {}),
    label: () => t.label,
    run: async (args: Record<string, unknown>) => {
      const out = await t.run(args, chatId)
      return { output: out.output, ...(out.ideaId ? { run: { kind: 'recipe' as const, title: out.card!.title, output: out.ideaId } } : {}) }
    }
  }))
}

/** The card a kept study leaves on its reply: after it, the chat is no longer a study (it gets the normal set-up). */
export const STUDY_KEPT = 'Kept a study in Library › Studies'

/**
 * The tools a study method brings: study_scan (a folder's make-up) and study_save (ends the reply with the study kept);
 * study-game also its quick study's study_breakdown.
 * A study saved in a project's chat belongs to that project (its way's Study step is then done).
 */
function studyTools(chatId?: string, method?: string): LocalTool[] {
  // a game's breakdown and its standard are study-game's alone, and its deeper study saves only the standard
  const deeper = method === 'study-game' && deeperChat(chatId)
  const offered = (name: string): boolean =>
    name === 'study_scan' || (deeper ? name === 'study_standard' : name === 'study_save' || (name === 'study_breakdown' && method === 'study-game'))
  return studyToolSpecs().filter((t) => offered(t.name)).map((t) => ({
    name: t.name,
    description: t.description,
    parameters: t.parameters,
    ...(t.final ? { final: true } : {}),
    ...(t.ends ? { ends: true } : {}),
    label: () => t.label,
    run: async (args: Record<string, unknown>) => {
      const output = runStudyTool(t.name, args)
      const saved = t.final && !output.includes('"error"')
      const projectId = saved && chatId ? getChat(chatId)?.projectId : undefined
      const id = projectId ? (JSON.parse(output) as { id?: string }).id : undefined
      if (projectId && id) linkStudy(id, projectId)
      // the save carries the reply and ends it: writing those few lines was a round of its own (about 14k input tokens)
      const say = saved && t.ends ? String(args['reply'] ?? '').slice(0, 1500) : ''
      return { output, ...(say ? { say } : {}), ...(saved ? { run: { kind: 'skill' as const, title: STUDY_KEPT, output: String(args['name'] ?? '') } } : {}) }
    }
  }))
}

/**
 * A chat started from a Lab suggestion's Build gets only the tools what it becomes needs (library_keep for that kind; a
 * plugin or capability: the kinds its pieces are, and save_plugin), and idea_mark_built. A plugin with a screen and a
 * project change are built by Claude Code, which has them on its bridge.
 */
export function buildTools(becomes: IdeaBecomes, chatId: string): LocalTool[] {
  // a workflow is marked built when its mapper session starts, a project when it is made: their chats save nothing
  if (becomes === 'workflow' || becomes === 'project') return []
  const pieces: Partial<Record<BuildKind, LocalTool[]>> = {
    plugin: [keepTool(['skill', 'role', 'tool'], chatId), savePluginTool()],
    decide: [keepTool(['tool'], chatId)],
    capability: [keepTool(['skill', 'role', 'tool'], chatId), knowHowTool(WORKFLOW_SAVE, runWorkflowSave, chatId, 'Saving the workflow…'), savePluginTool()]
  }
  const tools = isKeepKind(becomes) ? [keepTool([becomes], chatId)] : (pieces[becomes] ?? [])
  return [...tools, { ...knowHowTool(IDEA_BUILT, runIdeaBuilt, chatId, becomes === 'decide' ? 'Keeping the decision…' : 'Marking it built…'), final: true }]
}

/** What a plugin's page still lacks, for the plugin-creator to offer (never to insist on). */
const pageGaps = (p: PluginInfo): string => {
  const gaps = [!p.about && 'about', !p.features?.length && 'main uses', p.examples.length < 2 && 'prompts', !p.category && 'category', !p.website && 'website', p.madeIcon && 'own logo'].filter(Boolean)
  return gaps.length ? ` (page could add: ${gaps.join(', ')})` : ''
}

function savePluginTool(): LocalTool {
  return {
    name: 'save_plugin',
    description: "Save a plugin to the user's Market: their tools and skills bundled, with example prompts and, if the user gave them, its page details. Saving under the name of one of their plugins updates it (fields left out stay as they are). Only after the user agreed to it.",
    parameters: {
      type: 'object',
      properties: {
        name: { type: 'string' },
        description: { type: 'string', description: 'What it is for, one line.' },
        examples: { type: 'array', items: { type: 'string' }, description: 'Two or three prompts to try it, in the user\'s words.' },
        tools: { type: 'array', items: { type: 'string' }, description: 'Names of Market tools to include.' },
        skills: { type: 'array', items: { type: 'string' }, description: 'Names of skills to include.' },
        roles: { type: 'array', items: { type: 'string' }, description: 'Names of roles to include (made first with library_keep when new).' },
        workflows: { type: 'array', items: { type: 'string' }, description: 'Titles of workflows to include.' },
        guide: { type: 'string', description: 'How and when an AI uses it: which piece does what, in what order, what the user gives it. What an AI reads when it opens the plugin.' },
        about: { type: 'string', description: 'Optional page detail: a short paragraph on what it does and for whom.' },
        features: { type: 'array', items: { type: 'object', properties: { title: { type: 'string' }, text: { type: 'string' } }, required: ['title', 'text'] }, description: 'Optional: two to four main uses, a short title and one line each.' },
        category: { type: 'string', description: 'Optional: e.g. Productivity, Writing, Developer tools, Design, Finance, Research.' },
        website: { type: 'string', description: 'Optional: a https link about it.' }
      },
      required: ['name', 'description']
    },
    label: () => 'Saving the plugin…',
    run: async (args) => {
      try {
        const names = (k: string): string[] => (Array.isArray(args[k]) ? (args[k] as unknown[]).map((x) => String(x).toLowerCase()) : [])
        const tools = listMarket().filter((t) => names('tools').includes(t.name.toLowerCase()))
        const skills = enabledSkills().filter((s) => names('skills').includes(s.name.toLowerCase()))
        const roles = listRoles().filter((r) => !r.retired && names('roles').includes(r.name.toLowerCase()))
        const { workflowIds } = piecesByName(args)
        const page = Object.fromEntries((['about', 'features', 'category', 'website'] as const).filter((k) => args[k] !== undefined).map((k) => [k, args[k]]))
        const have = listPlugins().find((p) => p.name.toLowerCase() === String(args['name'] ?? '').trim().toLowerCase())
        savePlugin(
          {
            name: String(args['name'] ?? ''),
            description: String(args['description'] ?? ''),
            examples: names('examples').length ? (args['examples'] as string[]) : [],
            // updating one: tools and skills left out stay as they were
            toolIds: names('tools').length || !have ? tools.map((t) => t.id) : have.toolIds,
            skillIds: names('skills').length || !have ? skills.map((s) => s.id) : have.skillIds,
            ...(roles.length ? { roleIds: roles.map((r) => r.id) } : {}),
            ...(workflowIds.length ? { workflowIds } : {}),
            ...(typeof args['guide'] === 'string' && args['guide'].trim() ? { guide: args['guide'] } : {}),
            ...page
          },
          'chat'
        )
        return { output: JSON.stringify({ saved: args['name'], tools: tools.map((t) => t.name), skills: skills.map((s) => s.name), roles: roles.map((r) => r.name) }), run: { kind: 'skill', title: 'Saved a plugin to your Market', output: String(args['name'] ?? '') } }
      } catch (e) {
        return { output: JSON.stringify({ error: e instanceof Error ? e.message : String(e) }) }
      }
    }
  }
}

/**
 * The skills part of a ChatGPT reply's set-up: the list, and the tools that open and read skills; skills that load
 * always come whole, as their own part (it changes only when they do, so it stays cached). A chat touches no files,
 * so skills that load with files (the kits' guidelines among them) are in the list, opened when the talk is about them.
 * The skills a chat sees: every switched-on skill, or only a role's own (its links, on or off in the Market); with
 * kit, the guidelines of the project's kits too, fitted to the project (its kinds and picks) when opened. refuse: skills
 * this chat may not open, with why (they stay listed, so the list stays cached).
 */
/** Skills that keep skills themselves with library_keep: beside them, skill-creator is refused (SKILL_CREATOR_NOT_NEEDED). */
export const KEEPS_SKILLS = ['learn-from-source', 'research-product']
const SKILL_CREATOR_NOT_NEEDED = 'Not needed here: library_keep takes a skill as it is (its name, a description saying when to use it, and its instructions). Write it straight there.'

export function skillSetup(only?: string[], skip: string[] = [], kit?: { projectId?: string }, chatId?: string, refuse: Record<string, string> = {}, lend: Record<string, LocalTool[]> = {}): { instructions: string; always: string; tools: LocalTool[] } | null {
  let skills: SkillInfo[]
  try {
    const all = listSkills(kit?.projectId)
    const own = all.filter((s) => s.source !== 'kit' && (only ? only.includes(s.id) : s.enabled) && !skip.includes(s.id))
    skills = [...(kit ? all.filter((s) => s.source === 'kit') : []), ...own]
  } catch {
    return null
  }
  if (!skills.length) return null
  const always = skills
    .filter((s) => s.loads === 'always')
    .map((s) => {
      try {
        const d = getSkill(s.id)
        return `Skill "${s.name}" (always follow it):\n${d.sent ?? d.body}`
      } catch {
        return ''
      }
    })
    .filter(Boolean)
    .join('\n\n')
  const listed = skills.filter((s) => s.loads !== 'always')
  // skills opened in this reply (kept open ones too): one that keeps what it makes with library_keep (a takeaway, a
  // research team's skills) needs no how-to for writing a skill. Opened beside learn-from-source, skill-creator and two
  // of its files rode along on the reply's last rounds (about 11k input tokens each) to keep one skill.
  const opened = new Set<string>()
  const refused = (s: { name: string; id: string }): string | undefined =>
    refuse[s.name] ?? refuse[s.id] ?? (s.name === 'skill-creator' && KEEPS_SKILLS.some((k) => opened.has(k)) ? SKILL_CREATOR_NOT_NEEDED : undefined)
  const openSkill: LocalTool = {
    name: 'open_skill',
    description: 'Open a skill: its instructions and file list.',
    parameters: { type: 'object', properties: { name: { type: 'string' }, areas: { type: 'array', items: { type: 'string' }, description: "A design skill's parts of an app to open (from its index)." } }, required: ['name'] },
    label: (a) => `Opening the ${String(a['name'] ?? '')} skill…`,
    run: async (args) => {
      try {
        const areas = Array.isArray(args['areas']) ? (args['areas'] as unknown[]).map(String).filter(Boolean).slice(0, 12) : undefined
        const s = getSkill(String(args['name'] ?? ''), kit?.projectId, areas)
        if (s.source === 'kit' && !kit) return { output: JSON.stringify({ error: `${s.name} is not for this chat.` }) }
        if (!s.enabled) return { output: JSON.stringify({ error: `${s.name} is switched off in the Market.` }) }
        const no = refused(s)
        if (no) return { output: JSON.stringify({ error: no }) }
        opened.add(s.name)
        recordSkillUse(s.id)
        const files = s.files.filter((f) => f.toLowerCase() !== 'skill.md')
        let extra = ''
        const addTools: LocalTool[] = []
        // keeping know-how comes with the skill it goes in: a line into a guideline skill (or a version picked), a method from skill-creator
        if (s.source === 'kit') addTools.push(keepTool(['line'], chatId))
        if (s.name === 'skill-creator') addTools.push(keepTool(['skill'], chatId))
        if (s.source === 'kit' && s.id !== 'kit-performance' && s.id !== 'kit-brand') addTools.push(knowHowTool(SKILL_PICK, runSkillPick, chatId, 'Keeping a version…'))
        // learning from a source: what a takeaway can be, kept on the user's yes (what needs building waits in the inbox),
        // compared with what the user has (handed over now: no listing round); only those kinds, so the tool stays small
        if (s.name === 'learn-from-source') {
          // with the finding tool: told what the user has, it still opened the libraries to look before keeping, a round
          // of its own (about 12k input tokens)
          addTools.push(keepTool(['line', 'effect', 'skill', 'role', 'tool'], chatId, Object.keys(BUILD_KINDS) as BuildKind[]), findTool())
          extra = `

What the user has now:
${whatTheUserHas()}`
        }
        // research before building: keeping references (they join the chat's research at once) and writing the board, with the chat's research and the user's
        // roles handed over now (no reading round)
        if (s.name === 'research-product' && chatId) {
          // the team it proposes is made only on the user's yes: a role, and the skills it needs (for_role)
          addTools.push(researchSaveTool(chatId), keepTool(['reference', 'role', 'skill'], chatId))
          const roles = listRoles().filter((r) => !r.builtin).map((r) => r.name).slice(0, 30)
          extra = `${researchBrief(chatId)}\n\nTheir roles: ${roles.length ? roles.join(', ') : 'none yet'}.`
        }
        // a study method: the folder scan, the save that ends the reply, the method's own tools (playing a game through its
        // window) and the parts library for its plan (handed over now)
        if (s.name.startsWith('study-') || s.name === 'decompile-build') {
          addTools.push(...studyTools(chatId, s.name), ...methodTools(s.name))
          extra = studyBrief(s.name, chatId)
        }
        // modding a game unpacks its build first (the study's unpack tool, without the rest of a study)
        if (s.name === 'mod-game') addTools.push(...methodTools(s.name))
        // asking for a capability: what the user has, with each plugin's line, and what this chat's searches found
        // (tool outputs leave the history after a reply), handed over now: no listing round, no search done twice
        if (s.name === 'get-capability') {
          addTools.push(...capabilityTools(chatId))
          const plugins = listPlugins().filter((p) => p.enabled !== false)
          extra = `

What the user has now:
${whatTheUserHas()}${plugins.length ? `
- What their plugins do: ${plugins.map((p) => `${p.name} (${p.description.slice(0, 100) || 'no description'})`).join('; ')}` : ''}${foundNote(chatId)}`
        }
        if (s.name === 'plugin-creator') {
          addTools.push(savePluginTool(), keepTool(['tool'], chatId))
          const tools = listMarket()
          const plugins = listPlugins()
          extra = `\n\nWhat the user has now:\n- Market tools: ${tools.map((t) => `${t.name} (${t.description.slice(0, 100)})`).join('; ') || 'none'}\n- Skills: ${enabledSkills()
            .map((x) => x.name)
            .join(', ')}\n- Plugins: ${plugins.map((p) => `${p.name}${p.source === 'chat' || p.source === 'you' ? pageGaps(p) : ''}`).join(', ') || 'none'}`
        }
        // the user's workflow for the same job (a step names this skill), with its tools: a chat that opened the method
        // never opened the workflow, and its tips were missed
        const planner = workflowsForSkill(s.name)
        if (planner) {
          addTools.push(...plannerTools(() => getChat(chatId ?? '')?.title ?? 'a chat'))
          extra += `\n\n${planner}`
        }
        // tools of a capability it uses, lent by the reply (learning from a source reads with the browser's: opening the
        // browser was a round of its own before the page was read, about 13k input tokens)
        addTools.push(...(lend[s.name] ?? []))
        // the capability tools it hands over: said, or the reply still opened the libraries capability for the same two
        // tools (a round of its own, about 13–17k input tokens, in each reply of a learn chat)
        const came = addTools.map((t) => t.name).filter((n) => n.startsWith('library_') || n.startsWith('browser_') || n.startsWith('workflow_'))
        const caps = [...new Set(came.map((n) => (n.startsWith('library_') ? 'libraries' : n.startsWith('workflow_') ? 'workflows' : 'browser')))]
        if (came.length) extra += `\n\n${came.join(', ')} came with this skill: use ${came.length > 1 ? 'them' : 'it'}, not the ${caps.join(' or ')} capability.`
        return {
          output: `# Skill: ${s.name}\n${s.sent ?? s.body}${files.length ? `\n\nIts files (read with read_skill_file when a step needs one): ${files.join(', ')}` : ''}${extra}`,
          run: { kind: 'skill', title: 'Followed a skill', output: s.name },
          ...(addTools.length ? { addTools } : {})
        }
      } catch (e) {
        return { output: JSON.stringify({ error: e instanceof Error ? e.message : String(e) }) }
      }
    }
  }
  const readFile: LocalTool = {
    name: 'read_skill_file',
    description: 'Read one file of a skill.',
    parameters: { type: 'object', properties: { name: { type: 'string' }, path: { type: 'string' } }, required: ['name', 'path'] },
    label: (a) => `Reading ${String(a['path'] ?? '')}…`,
    run: async (args) => {
      try {
        const no = refused(getSkill(String(args['name'] ?? ''), kit?.projectId))
        if (no) return { output: JSON.stringify({ error: no }) }
        return { output: readSkillFile(String(args['name'] ?? ''), String(args['path'] ?? '')) }
      } catch (e) {
        return { output: JSON.stringify({ error: e instanceof Error ? e.message : String(e) }) }
      }
    }
  }
  return { instructions: listed.length ? SKILLS_INTRO(listed) : '', always, tools: [openSkill, readFile] }
}
