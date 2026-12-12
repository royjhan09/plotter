import { describe, expect, it, vi } from 'vitest'

// two skills that keep what they make with library_keep, and skill-creator, the how-to for writing a skill
const skill = (name: string) => ({ id: name, name, description: `${name} skill`, source: 'plotter', enabled: true, loads: 'needed', files: ['SKILL.md', 'references/patterns.md'], body: `How to ${name}.` })
const skills = ['learn-from-source', 'skill-creator', 'research-product'].map(skill)
const read: string[] = []
vi.mock('./workflowLookup', () => ({ workflowsForSkill: () => '', plannerTools: () => [] }))
vi.mock('@private/main/skills', () => ({
  listSkills: () => skills,
  enabledSkills: () => skills,
  getSkill: (n: string) => skills.find((s) => s.name === n || s.id === n)!,
  readSkillFile: (n: string, p: string) => (read.push(`${n}/${p}`), `file ${p}`),
  recordSkillUse: () => undefined
}))
vi.mock('@private/main/ideaTools', () => ({ IDEA_BUILT: { name: 'idea_mark_built' }, runIdeaBuilt: () => '', whatTheUserHas: () => '- Skills: none' }))
vi.mock('@private/main/intake', () => ({
  keepSpec: () => ({ name: 'library_keep', description: '', parameters: {} }),
  runKeep: async () => ({ output: 'kept' }),
  LIBRARY_FIND: { name: 'library_find', description: '', parameters: {} },
  runFind: () => 'found'
}))
vi.mock('@private/main/skillSave', () => ({ SKILL_PICK: { name: 'skill_pick' }, runSkillPick: () => '' }))
vi.mock('./research', () => ({ researchBrief: () => '', researchSaveTool: () => ({ name: 'research_save', description: '', parameters: {}, label: () => '', run: async () => ({ output: '' }) }) }))
vi.mock('@private/main/plugins', () => ({ listPlugins: () => [], savePlugin: () => undefined }))
vi.mock('@private/main/roles', () => ({ listRoles: () => [] }))
vi.mock('@private/main/market', () => ({ listMarket: () => [] }))
vi.mock('@private/main/studies', () => ({ linkStudy: () => undefined, runStudyTool: () => '', studyBrief: () => '', deeperChat: () => false, studyToolSpecs: [] }))
vi.mock('./store', () => ({ getChat: () => null }))
vi.mock('@private/main/studyMethods', () => ({ methodTools: () => [] }))
vi.mock('@private/main/capability', () => ({ capabilitySpecs: [], foundNote: () => '', piecesByName: () => [], runWorkflowSave: () => '', WORKFLOW_SAVE: { name: 'workflow_save' } }))

const { skillSetup } = await import('./skillsChat')
const signal = new AbortController().signal

/** A reply's skill tools: open_skill and read_skill_file, sharing what this reply has opened. */
function reply(): { open: (name: string) => Promise<{ output: string; addTools?: { name: string }[] }>; read: (name: string, path: string) => Promise<string> } {
  const tools = skillSetup(undefined, [], undefined, 'chat1')!.tools
  const run = (n: string, a: Record<string, unknown>) => tools.find((t) => t.name === n)!.run(a, signal)
  return { open: (name) => run('open_skill', { name }), read: async (name, path) => (await run('read_skill_file', { name, path })).output }
}

describe('a skill that keeps what it makes needs no how-to beside it', () => {
  it('refuses skill-creator and its files once the learning skill is open, and hands the learning skill both library tools', async () => {
    const r = reply()
    const learn = await r.open('learn-from-source')
    expect(learn.addTools?.map((t) => t.name)).toEqual(['library_keep', 'library_find'])
    expect(JSON.parse((await r.open('skill-creator')).output).error).toMatch(/library_keep takes a skill/)
    read.length = 0
    expect(JSON.parse(await r.read('skill-creator', 'references/patterns.md')).error).toMatch(/library_keep takes a skill/)
    expect(read).toEqual([])
  })

  it('opens skill-creator as usual where nothing else keeps skills', async () => {
    const r = reply()
    expect((await r.open('skill-creator')).output).toContain('# Skill: skill-creator')
    expect(await r.read('skill-creator', 'references/patterns.md')).toBe('file references/patterns.md')
  })
})

describe('a skill brings the capability tools it reads with', () => {
  it('hands the learning skill the browser tools the reply lends it, and says they came with it', async () => {
    const lent = ['browser_open', 'browser_scroll', 'browser_video'].map((name) => ({ name, description: '', parameters: {}, label: () => '', run: async () => ({ output: '' }) }))
    const tools = skillSetup(undefined, [], undefined, 'chat1', {}, { 'learn-from-source': lent })!.tools
    const learn = await tools.find((t) => t.name === 'open_skill')!.run({ name: 'learn-from-source' }, signal)
    expect(learn.addTools?.map((t) => t.name)).toEqual(['library_keep', 'library_find', 'browser_open', 'browser_scroll', 'browser_video'])
    expect(learn.output).toContain('library_keep, library_find, browser_open, browser_scroll, browser_video came with this skill: use them, not the libraries or browser capability.')
    // another skill gets none of them
    const other = await tools.find((t) => t.name === 'open_skill')!.run({ name: 'research-product' }, signal)
    expect(other.addTools?.map((t) => t.name) ?? []).not.toContain('browser_open')
  })
})

describe('every tool a method names comes with it', () => {
  it('lends a reading method only the tools it was lent, and none to a method lent nothing', async () => {
    const lent = (names: string[]) => names.map((name) => ({ name, description: '', parameters: {}, label: () => '', run: async () => ({ output: '' }) }))
    const tools = skillSetup(undefined, [], undefined, 'chat1', {}, { 'research-product': lent(['browser_open', 'browser_read', 'browser_scroll', 'browser_video']) })!.tools
    const open = (name: string) => tools.find((t) => t.name === 'open_skill')!.run({ name }, signal)
    expect((await open('research-product')).addTools?.map((t) => t.name)).toEqual(['research_save', 'library_keep', 'browser_open', 'browser_read', 'browser_scroll', 'browser_video'])
    expect((await open('learn-from-source')).addTools?.map((t) => t.name)).toEqual(['library_keep', 'library_find'])
  })
})

describe('the skills list', () => {
  it('lists methods for one job as one line, each by the kind it is for', async () => {
    const { SKILLS_INTRO } = await import('./skillsChat')
    const list = ['learn-from-source', 'game-speed', 'web-speed', 'study-website', 'mod-game'].map(skill) as unknown as Parameters<typeof SKILLS_INTRO>[0]
    const lines = SKILLS_INTRO(list).split('\n').slice(1)
    expect(lines).toEqual([
      '- learn-from-source: learn-from-source skill',
      '- Making something faster, measured before and after (when it runs slow, or before a release): game-speed (a game), web-speed (a website or web app). Open the one that fits.',
      '- study-website: study-website skill',
      '- mod-game: mod-game skill'
    ])
  })
})
