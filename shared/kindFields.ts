import type { IdeaBecomes, KeepKind } from './kinds'

/**
 * What only writing or building an item needs: where it lands, who makes it, and each kind's fields: what the one keeping tool (library_keep) asks for and the Keep form shows, with a hint for the
 * model and an example for the form. Kept apart from kinds.ts so only what writes an item loads it.
 */

export type FieldType = 'text' | 'long' | 'list' | 'number' | 'code' | 'choice'
export interface KindField {
  key: string
  label: string
  type: FieldType
  required?: boolean
  /** For the model. */
  hint: string
  /** The Keep form's example in the field (the hint when there is none). */
  example?: string
  options?: string[]
  /** Only an AI fills it in (an id it found): the Keep form leaves it out. */
  model?: boolean
}

export const GUIDELINES = ['design-ui', 'design-ux', 'design-copy', 'brand', 'performance']
const PROJECT_KINDS = 'app, desktop, ai, canvas, game, game2d, game3d, mobile, site'

/** Where an item of each kind lands. */
export const KIND_WHERE: Record<KeepKind, string> = {
  line: 'the guideline skill it goes in',
  effect: 'Library › Effects',
  'perf-budget': 'Library › Performance',
  'perf-pattern': 'Library › Performance',
  component: 'Library › Design kits',
  part: 'Library › Parts',
  asset: 'Library › Assets',
  reference: "the chat's research and Library › References",
  skill: 'your Skills',
  role: 'your team (Company › Roles)',
  tool: 'your Market, switched off until you check it'
}

/** Who makes it once Build is pressed (the line under the Build sheet). */
export const KIND_MAKER: Record<IdeaBecomes, string> = {
  line: 'ChatGPT adds it after you agree to the line',
  effect: 'ChatGPT keeps it after you agree to it',
  'perf-budget': 'ChatGPT adds it after you agree to it',
  'perf-pattern': 'ChatGPT adds it after you agree to it',
  component: 'ChatGPT adds it after you agree to it',
  part: 'Claude Code keeps it after you agree to it',
  asset: 'Claude Code keeps it after you agree to it',
  reference: 'ChatGPT keeps it while researching',
  skill: 'ChatGPT builds it after you agree to its plan',
  role: 'ChatGPT builds it after you agree to its plan',
  tool: 'ChatGPT builds it after you agree to its plan',
  plugin: 'ChatGPT builds it after you agree to its plan',
  screen: 'Claude Code builds it after you agree to its plan',
  change: 'Claude Code builds it after you agree to its plan',
  workflow: 'The Workflow mapper maps it beside a new chat',
  project: 'Makes the project now, with this as its notes',
  decide: 'ChatGPT compares them, then you choose',
  capability: 'Each piece is made after you agree, then kept as one plugin'
}

/** Each kind's fields. */
export const KIND_FIELDS: Record<KeepKind, KindField[]> = {
  line: [
    { key: 'skill', label: 'Skill', type: 'choice', options: GUIDELINES, required: true, hint: 'design-ui: look and layout; design-ux: behaviour and motion; design-copy: words on screen; brand: colour, type, logo, voice; performance: speed' },
    { example: 'A click changes the screen first and saves after', key: 'text', label: 'Line', type: 'long', required: true, hint: 'What to do and when, one or two sentences' },
    { key: 'category', label: 'Category', type: 'text', hint: 'design-ui Layout, Icons, Buttons, Spacing, Shape, Text, Format; design-ux Behaviour, Motion, Navigation, Forms, Chat; design-copy Copy; brand Colour, Type, Logo, Imagery, Voice; performance Loading, Responsiveness, Rendering, Animation, Data, Memory, Assets, AI calls, Measuring' },
    { key: 'area', label: 'Area', type: 'text', hint: 'The part of an app it is about: Chat & AI, Diagrams, Prototypes or Games (it then loads only with those files), else Layout, Forms… (reuse one the skill has)' },
    { key: 'topic', label: 'Topic', type: 'text', hint: 'Only for a version of a decision the skill has another version of (same area and topic)' },
    { key: 'when', label: 'Its case', type: 'text', hint: 'With topic: the case this version is for' },
    { key: 'applies_to', label: 'Fits', type: 'list', hint: `Kinds of project, only when it does not fit every app: ${PROJECT_KINDS}` },
    { example: 'Measured: listing 60 chats went from 37 ms to 1.7 ms', key: 'measured', label: 'Measured', type: 'long', hint: 'performance only: what it rests on (before → after); kept, never sent, so text keeps one short comparison at most' },
    { key: 'impact', label: 'Impact', type: 'choice', options: ['high', 'medium', 'low'], hint: 'performance only, from what you measured: high (breaks a budget, a round, ~10k tokens or 100 ms+, unbounded), medium (clear gain), low' }
  ],
  effect: [
    { example: 'A finish that feels earned', key: 'name', label: 'Effect', type: 'text', required: true, hint: 'A short name (A finish that feels earned); the name of one they have adds the way to it' },
    { example: 'Proud: the last move was mine and it was big', key: 'feeling', label: 'Feeling', type: 'text', required: true, hint: 'What the player should feel, in their words' },
    { example: 'A quiet step gets an out-of-scale reward, so the solve feels like an achievement', key: 'why', label: 'Why it works', type: 'long', hint: 'The psychology, a sentence or two' },
    { example: 'level end, last move', key: 'situations', label: 'Fits', type: 'list', hint: 'Kinds of moment (level end, wrong move), reusing the words in use' },
    { example: 'The last correct move fires a word, a floating score and a burst within 0.5 s', key: 'mechanism', label: 'The way', type: 'long', required: true, hint: "What it does, told without any one game's art" },
    { example: 'The word lands on the very tap that solved it', key: 'carries', label: 'What carries it', type: 'text', hint: 'What in it carries the effect' },
    { example: 'particles, a word, a sound', key: 'needs', label: 'Needs', type: 'list', hint: 'What it needs to be made (a face, particles, a sound)' },
    { example: 'Meowdoku', key: 'seen', label: 'Seen in', type: 'text', hint: 'The game or example it was shown with' }
  ],
  'perf-budget': [
    { example: 'A click answers', key: 'name', label: 'Budget', type: 'text', required: true, hint: 'What it limits (A click answers)' },
    { example: 'under 100 ms', key: 'limit', label: 'Limit', type: 'text', required: true, hint: 'under 100 ms' },
    { example: 'From the click to the next paint, in the Performance panel', key: 'measure', label: 'How to measure', type: 'long', required: true, hint: 'How to measure it' }
  ],
  'perf-pattern': [
    { example: 'Wait for a pause', key: 'name', label: 'Pattern', type: 'text', required: true, hint: 'Its name (Wait for a pause)' },
    { key: 'use_when', label: 'Use when', type: 'text', required: true, hint: 'The situation it is for' },
    { key: 'code', label: 'Code', type: 'code', required: true, hint: 'The code, with a line or two on how to adapt it' },
    { key: 'category', label: 'Category', type: 'text', hint: 'Loading, Responsiveness, Rendering, Animation, Data, Memory, Assets, AI calls, Measuring' }
  ],
  component: [
    { key: 'name', label: 'Piece', type: 'text', required: true, hint: 'Its name (Effect card); the name of one in the kit makes it a new version of that one' },
    { key: 'use_when', label: 'Use when', type: 'text', required: true, hint: 'The situation it is for' },
    { key: 'code', label: 'Code', type: 'code', required: true, hint: 'Self-contained HTML with a <style>; adjustable values as CSS variables with defaults: var(--name, default)' },
    { key: 'category', label: 'Category', type: 'text', hint: 'Buttons, Inputs, Icons, Layout, Cards, Navigation…' },
    { key: 'level', label: 'Level', type: 'choice', options: ['element', 'pattern', 'feature'], hint: 'element, pattern or feature' },
    { key: 'uses', label: 'Built from', type: 'list', hint: 'Names of the kit pieces it is built from' }
  ],
  part: [
    { example: 'Job queue', key: 'name', label: 'Part', type: 'text', required: true, hint: 'What it is (Job queue); the name of one kept before makes it a new version' },
    { example: 'Work that must run one at a time', key: 'use_when', label: 'Use when', type: 'text', required: true, hint: 'When to reach for it, a few words' },
    { key: 'about', label: 'About', type: 'long', required: true, hint: 'What it does and how to wire it in, a few sentences' },
    { example: 'src/queue.ts, src/queue.test.ts', key: 'files', label: 'Files', type: 'list', required: true, hint: 'Its files, as paths in the project (the test too)' },
    { example: 'Node', key: 'stack', label: 'Built with', type: 'text', required: true, hint: 'React, Node, Electron + React + Vite' },
    { key: 'applies_to', label: 'Fits', type: 'list', hint: `Kinds of project: ${PROJECT_KINDS}` },
    { key: 'test', label: 'Test', type: 'text', hint: 'Its test file, or the command that tests it' },
    { key: 'effect', label: 'Makes the effect', type: 'text', hint: 'The id of the effect it builds a way of (from library_find)', model: true },
    { key: 'way', label: 'Way', type: 'number', hint: "Which of the effect's ways it builds (its number)", model: true }
  ],
  asset: [
    { key: 'name', label: 'Asset', type: 'text', required: true, hint: 'What it is (Coin pickup sound)' },
    { key: 'file', label: 'File', type: 'text', required: true, hint: 'Its path in the project' },
    { key: 'tags', label: 'Tags', type: 'list', hint: 'Words to find it by' },
    { key: 'license', label: 'Licence', type: 'text', hint: 'Its licence, when it is not your own' }
  ],
  reference: [
    { example: 'Meowdoku: the 82% passed popup', key: 'title', label: 'Title', type: 'text', required: true, hint: 'What it is, a few words' },
    { example: 'https://www.youtube.com/watch?v=…', key: 'url', label: 'Link', type: 'text', required: true, hint: 'The source: the video, page or sound' },
    { key: 'kind', label: 'Kind', type: 'choice', options: ['video', 'sound', 'page', 'image'], hint: 'video, sound, page or image' },
    { key: 'start', label: 'Starts', type: 'number', hint: 'Its moment in a video or sound, seconds' },
    { key: 'end', label: 'Ends', type: 'number', hint: 'Where the moment ends, seconds' },
    { key: 'frames', label: 'Frames', type: 'list', model: true, hint: 'Ids of frames you were shown (f3) that show it' },
    { key: 'shows', label: 'Shows', type: 'text', required: true, hint: 'What it shows, in a line' },
    { key: 'why', label: 'Why', type: 'text', required: true, hint: 'Why it is worth keeping, in a line' },
    { key: 'tags', label: 'Tags', type: 'list', hint: 'core, look, motion, sound, feel or hook' },
    { key: 'from', label: 'Product', type: 'text', hint: 'The product it is from, when not the one researched' }
  ],
  skill: [
    { key: 'name', label: 'Skill', type: 'text', required: true, hint: 'lowercase-words-with-hyphens; the name of one they have updates it' },
    { key: 'description', label: 'Use when', type: 'text', required: true, hint: 'What it does and when to use it, one line (under 300 characters)' },
    { key: 'instructions', label: 'Instructions', type: 'code', required: true, hint: 'The body of SKILL.md: short numbered steps, each a bold lead and what to do' },
    { key: 'loads', label: 'Loads', type: 'choice', options: ['needed', 'files', 'always'], hint: 'needed (opened when a job matches), files (with the files in paths), always (a few lines that must always hold)' },
    { key: 'paths', label: 'Paths', type: 'list', hint: 'Loads with files: globs, e.g. **/*.py' },
    { key: 'for_role', label: 'For the role', type: 'text', hint: "Made for one of the user's roles: its name" }
  ],
  role: [
    { example: 'Level designer', key: 'name', label: 'Role', type: 'text', required: true, hint: 'Its name' },
    { key: 'purpose', label: 'For', type: 'long', required: true, hint: 'What it is for, a sentence or two (its responsibilities, tools and look are drafted from it)' }
  ],
  tool: [
    { example: 'Figma', key: 'name', label: 'Tool', type: 'text', required: true, hint: 'Its name' },
    { key: 'description', label: 'Does', type: 'text', required: true, hint: 'What it does, for the model deciding when to use it' },
    { example: 'https://…', key: 'url', label: 'Address', type: 'text', hint: 'A server on the web: https://…' },
    { key: 'command', label: 'Command', type: 'text', hint: 'One on this PC: the command that starts it (npx)' },
    { key: 'args', label: 'Arguments', type: 'list', hint: "The command's arguments" }
  ]
}

/** The fields a draft still lacks before it can be kept (none: it is ready). */
export function missingFields(kind: KeepKind, draft: Record<string, unknown>): string[] {
  const empty = (v: unknown): boolean => v === undefined || v === null || (typeof v === 'string' && !v.trim()) || (Array.isArray(v) && !v.length)
  const missing = KIND_FIELDS[kind].filter((f) => f.required && empty(draft[f.key])).map((f) => f.key)
  if (kind === 'tool' && empty(draft['url']) && empty(draft['command'])) missing.push('url or command')
  return missing
}
