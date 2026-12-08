import type { IdeaBecomes, PluginInfo, SkillInfo } from '../shared/api'
import type { LocalTool } from './openai'
import { enabledSkills, getSkill, listSkills, readSkillFile, recordSkillUse } from '@private/main/skills'
import { SKILL_PICK, SKILL_SAVE, runSkillPick, runSkillSave } from '@private/main/skillSave'
import { IDEA_BUILT, IDEA_SAVE, MARKET_ADD, ROLE_SAVE, runIdeaBuilt, runIdeaSave, runMarketAdd, whatTheUserHas } from '@private/main/ideaTools'
import { makeRole } from './pageChat'
import { researchBrief, researchTools } from './research'
import { listPlugins, savePlugin } from '@private/main/plugins'
import { listRoles } from '@private/main/roles'
import { listMarket } from '@private/main/market'
import { runStudyTool, studyBrief, studyToolSpecs } from '@private/main/studies'
import { methodTools } from '@private/main/studyMethods'
import { capabilitySpecs, foundNote, piecesByName, runWorkflowSave, WORKFLOW_SAVE } from '@private/main/capability'
import { EFFECT_SAVE, runEffectSave } from '@private/main/effects'

/**
 * Skills in ChatGPT chats (public: it is how Plotter uses ChatGPT; the skills themselves are kept in the private
 * Market). As in ChatGPT, the model always sees each enabled skill's name and description (one short list,
 * which changes only when skills do, so it stays cached) and opens a skill when a job matches: open_skill gives
 * its instructions and file list; read_skill_file reads a reference or script when a step needs it. Opening
 * skill-creator or plugin-creator adds the tool that saves what was made (so those tools cost nothing otherwise).
 */

const MAX_LISTED = 40

export const SKILLS_INTRO = (skills: SkillInfo[]): string =>
  `Skills (the user's know-how: guidelines to follow and methods for specific jobs): before work that one is for, open it with open_skill and follow it without being reminded; read a method's other files with read_skill_file when a step needs them (scripts: run with run_python).
${skills
  .slice(0, MAX_LISTED)
  .map((s) => `- ${s.name}: ${s.description.replace(/\s+/g, ' ').slice(0, 260)}`)
  .join('\n')}${skills.length > MAX_LISTED ? `\n(and ${skills.length - MAX_LISTED} more: open_skill works with any skill name)` : ''}`

/** A tool that comes with a skill (skill_save, skill_pick, idea_save, market_add), as a chat gets it when it opens the skill. */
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

/** The tools a study method brings: study_scan (a folder's make-up) and study_save (ends the reply with the study kept). */
function studyTools(): LocalTool[] {
  return studyToolSpecs().map((t) => ({
    name: t.name,
    description: t.description,
    parameters: t.parameters,
    ...(t.final ? { final: true } : {}),
    label: () => t.label,
    run: async (args: Record<string, unknown>) => {
      const output = runStudyTool(t.name, args)
      const saved = t.final && !output.includes('"error"')
      return { output, ...(saved ? { run: { kind: 'skill' as const, title: 'Kept a study in Library › Studies', output: String(args['name'] ?? '') } } : {}) }
    }
  }))
}

/**
 * A chat started from a Lab suggestion's Build gets only the tools what it becomes needs (a skill: skill_save; a role:
 * role_save; a tool: market_add; a plugin: all three and save_plugin), and idea_mark_built. A plugin with a screen
 * and a project change are built by Claude Code, which has them on its bridge.
 */
/** Makes a role from its name and purpose (a suggestion built, or a role a research's team needs). */
function roleSaveTool(): LocalTool {
  return {
    name: ROLE_SAVE.name,
    description: ROLE_SAVE.description,
    parameters: ROLE_SAVE.parameters,
    label: () => 'Making the role…',
    run: async (args) => {
      try {
        const r = await makeRole(String(args['name'] ?? '').slice(0, 60), String(args['purpose'] ?? '').slice(0, 600))
        return { output: JSON.stringify({ made: r.name, tagline: r.tagline, responsibilities: r.responsibilities }), run: { kind: 'skill', title: `Made the role ${r.name}`, output: r.tagline ?? '' } }
      } catch (e) {
        return { output: JSON.stringify({ error: e instanceof Error ? e.message : String(e) }) }
      }
    }
  }
}

export function buildTools(becomes: IdeaBecomes, chatId: string): LocalTool[] {
  const roleSave = roleSaveTool()
  const skill = knowHowTool(SKILL_SAVE, runSkillSave, chatId, 'Saving the skill…')
  const tool = knowHowTool(MARKET_ADD, runMarketAdd, chatId, 'Adding a tool to the Market…')
  const workflow = knowHowTool(WORKFLOW_SAVE, runWorkflowSave, chatId, 'Saving the workflow…')
  const effect: LocalTool = { name: EFFECT_SAVE.name, description: EFFECT_SAVE.description, parameters: EFFECT_SAVE.parameters, label: () => 'Keeping an effect…', run: async (a) => ({ output: runEffectSave(a) }) }
  const pieces: Record<IdeaBecomes, LocalTool[]> = { line: [skill], effect: [effect], skill: [skill], role: [roleSave], tool: [tool], plugin: [skill, roleSave, tool, savePluginTool()], screen: [], change: [], workflow: [], project: [], decide: [tool], capability: [skill, roleSave, tool, workflow, savePluginTool()] }
  // a workflow is marked built when its mapper session starts, a project when it is made: their chats save nothing
  if (becomes === 'workflow' || becomes === 'project') return []
  return [...pieces[becomes], { ...knowHowTool(IDEA_BUILT, runIdeaBuilt, chatId, becomes === 'decide' ? 'Keeping the decision…' : 'Marking it built…'), final: true }]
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
        roles: { type: 'array', items: { type: 'string' }, description: 'Names of roles to include (made first with role_save when new).' },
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
export function skillSetup(only?: string[], skip: string[] = [], kit?: { projectId?: string }, chatId?: string, refuse: Record<string, string> = {}): { instructions: string; always: string; tools: LocalTool[] } | null {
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
        return `Skill "${s.name}" (always follow it):\n${getSkill(s.id).body}`
      } catch {
        return ''
      }
    })
    .filter(Boolean)
    .join('\n\n')
  const listed = skills.filter((s) => s.loads !== 'always')
  const openSkill: LocalTool = {
    name: 'open_skill',
    description: 'Open a skill: its instructions and file list.',
    parameters: { type: 'object', properties: { name: { type: 'string' } }, required: ['name'] },
    label: (a) => `Opening the ${String(a['name'] ?? '')} skill…`,
    run: async (args) => {
      try {
        const s = getSkill(String(args['name'] ?? ''), kit?.projectId)
        if (s.source === 'kit' && !kit) return { output: JSON.stringify({ error: `${s.name} is not for this chat.` }) }
        if (!s.enabled) return { output: JSON.stringify({ error: `${s.name} is switched off in the Market.` }) }
        const no = refuse[s.name] ?? refuse[s.id]
        if (no) return { output: JSON.stringify({ error: no }) }
        recordSkillUse(s.id)
        const files = s.files.filter((f) => f.toLowerCase() !== 'skill.md')
        let extra = ''
        const addTools: LocalTool[] = []
        // saving know-how comes with the skill it goes in: a line into a guideline skill (or a version picked), a method from skill-creator
        if (s.source === 'kit' || s.name === 'skill-creator') addTools.push(knowHowTool(SKILL_SAVE, runSkillSave, chatId, 'Saving to a skill…'))
        if (s.source === 'kit' && s.id !== 'kit-performance' && s.id !== 'kit-brand') addTools.push(knowHowTool(SKILL_PICK, runSkillPick, chatId, 'Keeping a version…'))
        // learning from a source: suggestions go to the Lab, compared with what the user has (handed over now: no listing round)
        if (s.name === 'learn-from-source') {
          addTools.push(knowHowTool(IDEA_SAVE, runIdeaSave, chatId, 'Keeping suggestions in the Lab…'))
          extra = `

What the user has now:
${whatTheUserHas()}`
        }
        // research before building: keeping references and writing the board, with the chat's research and the user's
        // roles handed over now (no reading round)
        if (s.name === 'research-product' && chatId) {
          // the team it proposes is made only on the user's yes: a role, and the skills it needs (skill_save for_role)
          addTools.push(...researchTools(chatId), roleSaveTool(), knowHowTool(SKILL_SAVE, runSkillSave, chatId, 'Saving the skill…'))
          const roles = listRoles().filter((r) => !r.builtin).map((r) => r.name).slice(0, 30)
          extra = `${researchBrief(chatId)}\n\nTheir roles: ${roles.length ? roles.join(', ') : 'none yet'}.`
        }
        // a study method: the folder scan, the save that ends the reply, the method's own tools (playing a game through its
        // window) and the parts library for its plan (handed over now)
        if (s.name.startsWith('study-')) {
          addTools.push(...studyTools(), ...methodTools(s.name))
          extra = studyBrief()
        }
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
          addTools.push(savePluginTool(), knowHowTool(MARKET_ADD, runMarketAdd, chatId, 'Adding a tool to the Market…'))
          const tools = listMarket()
          const plugins = listPlugins()
          extra = `\n\nWhat the user has now:\n- Market tools: ${tools.map((t) => `${t.name} (${t.description.slice(0, 100)})`).join('; ') || 'none'}\n- Skills: ${enabledSkills()
            .map((x) => x.name)
            .join(', ')}\n- Plugins: ${plugins.map((p) => `${p.name}${p.source === 'chat' || p.source === 'you' ? pageGaps(p) : ''}`).join(', ') || 'none'}`
        }
        return {
          output: `# Skill: ${s.name}\n${s.body}${files.length ? `\n\nIts files (read with read_skill_file when a step needs one): ${files.join(', ')}` : ''}${extra}`,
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
        return { output: readSkillFile(String(args['name'] ?? ''), String(args['path'] ?? '')) }
      } catch (e) {
        return { output: JSON.stringify({ error: e instanceof Error ? e.message : String(e) }) }
      }
    }
  }
  return { instructions: listed.length ? SKILLS_INTRO(listed) : '', always, tools: [openSkill, readFile] }
}
