import { usageRecord } from './usageRecord'
import { INSTRUCTIONS_INTRO, INSTRUCTIONS_VISUALS, WEB_INSTRUCTIONS, nextUsageSeq, runConversation, usageLog, type ConversationHandlers, type LocalTool } from './openai'
import { getChat, readFeatures } from './store'
import { decidedFor } from './decided'
import { chatDigest, projectContext, roleInProject } from './projects'
import { scopeTool } from './scopeTool'
import { deliverToSide } from './appEvents'
import { effectIndex, listEffects } from '@private/main/effects'
import { CHAT_KINDS, librariesLine } from '@private/main/intake'
import { generateWithKey, imageKeyStatus, IMAGES } from '@private/main/images'
import { prototypeGuide, prototypeTools } from './prototype'
import { sampleGuide, sampleTools } from './sample'
import { flowGuide, flowTools } from './flow'
import { brandFor, kitBrief, kitFor } from '@private/main/kits'
import { KIT_GUIDE, KIT_TAGS_GUIDE, kitToolSpecs, runKitTool } from '@private/main/kitOps'
import { getPerfKit, perfBrief, perfToolSpecs } from '@private/main/perfKit'
import { listParts, partToolSpecs } from '@private/main/parts'
import { BROWSER_GUIDE, browserToolSpecs, forChat, frontTab, paneVideo } from '@private/main/browserControl'
import { TERMINAL, hasTerminals, readTerminal } from '@private/main/terminal'
import { approveCall, browserRisk, builtinApprovals } from '@private/main/approvals'
import { buildTools, findTool, keepTool, KEEPS_SKILLS, skillSetup, STUDY_KEPT } from './skillsChat'
import { pluginPieces } from '@private/main/plugins'
import { buildBrief } from '@private/main/ideaTools'
import { projectWayParts } from '@private/main/projectWay'
import { getSkill } from '@private/main/skills'
import { addWishes, bumpRole, getRole, listRoles, workflowMapper } from '@private/main/roles'
import { STACK_GUIDE, stackChatTools, stackNow } from '@private/main/gameStack'
import { listTodos, saveTodo, TODO_MODEL_CAP, todoLine } from './todos'
import { companyIdOf, getCompany, roleTeam } from '@private/main/company'
import { getIdea, labCapture, noteIdea } from '@private/main/lab'
import { memberLine } from './team'
import { GUIDELINE_SKILLS, OWN_ROLE_TOOLS, ROLE_TOOL_INFO, STUDY_ASK, lockedRole, type Kit, type RoleEntity, type RoleTool } from '../shared/api'
import { pythonTool } from './python'
import { connectorTools } from './connectors'
import { marketCapability, marketTools, PLUGIN_OPENED, pluginCapabilities } from './marketChat'
import { pageSetup } from './pageChat'
import { GUEST_OFFER, WORKFLOW_GUIDE, WORKFLOW_ROLE, followSetup, getWorkflow, treesNote, workflowTools } from './workflow'
import { plannerNow, plannerTools, workflowsBrief } from './workflowLookup'
import { compactWorkflow } from '../shared/workflow'
import { pagePicturesTool } from './webPictures'
import { BRAINSTORM_NOTE, boardNote } from '../shared/board'
import type { Attachment, BesideChat, Chat, ReplyUsage, SendRequest } from '../shared/api'
import { keepOpen, keepSearching, markUse, tokensOf, usedBefore, usedIt } from './keptOpen'
import { oneNewTab } from './oneTab'

/** Skills a study chat (started by the Study box) is refused: they overlap its study method. */
const STUDY_REFUSED = ['learn-from-source', 'research-product']
/** A study chat lists only the study methods: it plays or reads one thing and saves what it found. */
const STUDY_SKILLS = ['study-game', 'study-website', 'study-app']

/**
 * Builds one reply from the user's settings: which tools the model may use (web search, memory, Python,
 * connected services) and what it is told (what was decided, deep research, the open canvas).
 */

/**
 * The browser tools a method reads pages and videos with: they come with its skill, not with a round opening the
 * browser; and in a study chat, which is offered no capabilities, they are its only way to the web.
 */
const READS = ['browser_open', 'browser_read', 'browser_scroll', 'browser_video']
/** The methods that read with them (study-website walks a site, so it brings the whole browser). */
const READING_METHODS = ['learn-from-source', 'research-product', 'study-game', 'study-app', 'mod-game']

/** The browser tools each method brings with it for this reply (none when the browser is off): one new tab for its pages. */
function lendBrowser(browserTools: LocalTool[], chatId?: string): Record<string, LocalTool[]> {
  const inTab = oneNewTab(() => frontTab(chatId))
  const reads = browserTools.filter((t) => READS.includes(t.name)).map(inTab)
  return { ...Object.fromEntries(READING_METHODS.map((m) => [m, reads])), 'study-website': browserTools.map(inTab) }
}

/** The Workflow mapper's method, sent with its ability's guide (see buildSetup). */
const WORKFLOW_SKILL = 'workflow-mapping'
/** A skill's instructions, to send already open ('' when it is missing or switched off in the Market). */
function openNow(name: string): string {
  try {
    const s = getSkill(name)
    return s.enabled ? (s.sent ?? s.body).trim() : ''
  } catch {
    return ''
  }
}

const BUILD_REAL_NOTE = `The real build is Claude Code's: when the user asks to build the thing itself (an app or game to run, ship or publish; anything for phones or made with an engine), do not write it in your reply and open no guideline skills for it: settle in a few lines what gets built first, then tell them to press Build this under your reply, which brings Claude Code into this chat with the whole conversation (it follows the project's guidelines itself). A ui preview is for trying out an idea, when they ask for one.`
const BUILD_REAL_REFUSED = "Not here: this project's real build is Claude Code's, and it follows the guidelines itself. Settle in a few lines what gets built first and tell the user to press Build this under your reply."
const PYTHON_INSTRUCTIONS =`Python: run_python runs Python 3 on the user's computer in a sandbox (Pyodide): numpy, pandas, matplotlib, scipy and the standard library (no openpyxl); no internet. For exact calculations, statistics, data analysis and charts from data; prefer chart blocks for numbers you already know.
- Attached files are under /data: each Excel sheet as /data/<file name without .xlsx>__<sheet name>.csv (pd.read_csv, never pd.read_excel); other text files as /data/<file name>.
- print() what you want to see; matplotlib figures show by themselves (no plt.show()). Korean text in charts works (Malgun Gothic is the default font): label charts in the user's language and do not change fonts.
- After it runs, explain the result.`

/** A study saves what it found with a tool, so its replies need plain text only. */
const PLAIN_FORMAT = 'Write replies as plain Markdown (short paragraphs, lists, a table where it helps).'
/** Who answers a check: its job is all in the Overseer's guide, so neither Plotter's conversation guidance nor the role's description goes with it. */
const CHECK_BASE = "You are the Overseer in Plotter, a personal desktop app. Reply in the user's language."
/** Every chat's base: who Plotter is, and the formats it draws for those whose replies use them. */
const FULL_INSTRUCTIONS = `${INSTRUCTIONS_INTRO}\n\n${INSTRUCTIONS_VISUALS}`

const CANVAS_INSTRUCTIONS = `Canvas: a long document the user will keep working on (essay, report, letter, plan, story) or a program over ~40 lines goes whole in a \`\`\`canvas block (\`\`\`canvas:python, \`\`\`canvas:javascript … for code); its first line is the title ("# 자기소개서 초안"). It opens in a side panel the user can edit; outside the block, say briefly what you wrote. To revise it: the complete updated document in a new canvas block with the same title, and a short note of what changed.`

const RESEARCH_INSTRUCTIONS = `Deep research mode is on. Research thoroughly before answering: search the web many times (typically 10–25 searches and page reads) across independent, reliable sources; read primary sources where possible; cross-check facts and note disagreements. Then write a long, well-structured report in the user's language: a short summary first, then numbered sections with headings, tables and charts where they help, and a "Sources" section at the end. Cite every important claim inline with domain-labelled links.`

function canvasContext(req: SendRequest): string {
  if (!req.canvas) return ''
  const c = req.canvas
  return `The canvas is open (the user may have edited it). Current content of "${c.title}"${c.lang ? ` (${c.lang})` : ''}:\n<<<CANVAS\n${c.text.slice(0, 60000)}\nCANVAS>>>\nIf the user asks for changes to it, reply with the complete updated document in a canvas block with the same title.`
}

/** Today as YYYY-MM-DD, local (to-do days are local). */
const localDay = (d = new Date()): string => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

/** The project's to-dos as the model reads them when it opens the list: the open ones, soonest first (capped). */
function todoGuide(projectId: string): string {
  const roles = listRoles()
  const who = (id: string): string => (id === 'you' ? 'the user' : (roles.find((r) => r.id === id)?.name ?? 'a role'))
  const open = listTodos({ projectId })
    .filter((t) => !t.doneAt)
    .sort((a, b) => (a.due ?? '9999').localeCompare(b.due ?? '9999'))
  const shown = open.slice(0, TODO_MODEL_CAP)
  return [
    `Today is ${localDay()}. The project's open to-dos (id | title | due | for whom), soonest first${open.length > shown.length ? ` (${shown.length} of ${open.length})` : ''}:`,
    shown.map((t) => `- ${todoLine(t, who)}`).join('\n') || '(none yet)',
    roles.length ? `A to-do can be for the user ("you") or one of these roles: ${roles.map((r) => r.name).join(', ')}.` : 'A to-do can be for the user ("you").',
    'Add to-dos with todo_add (several in one call: steps of a plan, tasks agreed in the chat), each short and doable, with a day (YYYY-MM-DD) when one was said or is clear. Change, re-date, re-assign or tick off with todo_change by id. Add only what the user asked for or agreed to; then say in a line what you added.'
  ].join('\n')
}

function todoTools(projectId: string, chatId: string): LocalTool[] {
  const roleId = (name: unknown): string | undefined => {
    const n = String(name ?? '').trim().toLowerCase()
    if (!n) return undefined
    if (['you', 'me', 'user', 'the user'].includes(n)) return 'you'
    return listRoles().find((r) => r.name.toLowerCase() === n)?.id
  }
  const day = (v: unknown): string | undefined => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : undefined)
  return [
    {
      name: 'todo_add',
      description: "Add to-dos to this project's to-do list.",
      parameters: {
        type: 'object',
        properties: {
          items: {
            type: 'array',
            items: {
              type: 'object',
              properties: { title: { type: 'string' }, due: { type: 'string', description: 'YYYY-MM-DD' }, time: { type: 'string', description: 'HH:MM' }, for: { type: 'string', description: '"you" or a role\'s name' }, notes: { type: 'string' } },
              required: ['title']
            }
          }
        },
        required: ['items']
      },
      label: () => 'Adding to the to-do list…',
      run: async (args) => {
        const items = Array.isArray(args['items']) ? (args['items'] as Record<string, unknown>[]).slice(0, 30) : []
        const added: string[] = []
        for (const it of items) {
          const title = String(it['title'] ?? '').trim()
          if (!title) continue
          const who = roleId(it['for'])
          const t = saveTodo({ title, projectId, chatId, ...(day(it['due']) ? { due: day(it['due'])! } : {}), ...(typeof it['time'] === 'string' ? { time: it['time'] } : {}), ...(who ? { assignee: who } : {}), ...(it['notes'] ? { notes: String(it['notes']) } : {}) }, 'ChatGPT')
          added.push(`${t.id} ${t.title}`)
        }
        return { output: JSON.stringify({ added }), run: { kind: 'todo', title: added.length === 1 ? 'Added a to-do' : `Added ${added.length} to-dos`, output: added.map((a) => a.replace(/^\S+ /, '')).join(' · ') } }
      }
    },
    {
      name: 'todo_change',
      description: "Change to-dos on this project's list by id: tick off (done true), re-open (done false), rename, re-date (due, empty to clear), re-assign (for).",
      parameters: {
        type: 'object',
        properties: {
          changes: {
            type: 'array',
            items: {
              type: 'object',
              properties: { id: { type: 'string' }, done: { type: 'boolean' }, title: { type: 'string' }, due: { type: 'string' }, time: { type: 'string' }, for: { type: 'string' }, notes: { type: 'string' } },
              required: ['id']
            }
          }
        },
        required: ['changes']
      },
      label: () => 'Updating the to-do list…',
      run: async (args) => {
        const changes = Array.isArray(args['changes']) ? (args['changes'] as Record<string, unknown>[]).slice(0, 40) : []
        const mine = new Set(listTodos({ projectId }).map((t) => t.id))
        const done: string[] = []
        for (const c of changes) {
          const id = String(c['id'] ?? '')
          if (!mine.has(id)) continue
          const t = saveTodo({
            id,
            ...(typeof c['done'] === 'boolean' ? { doneAt: c['done'] ? Date.now() : 0 } : {}),
            ...(typeof c['title'] === 'string' && c['title'].trim() ? { title: c['title'] } : {}),
            ...(typeof c['due'] === 'string' ? { due: day(c['due']) ?? '' } : {}),
            ...(typeof c['time'] === 'string' ? { time: c['time'] } : {}),
            ...(c['for'] !== undefined ? { assignee: roleId(c['for']) ?? '' } : {}),
            ...(typeof c['notes'] === 'string' ? { notes: c['notes'] } : {})
          })
          done.push(`${t.doneAt ? '✓ ' : ''}${t.title}`)
        }
        return { output: JSON.stringify({ changed: done.length }), run: { kind: 'todo', title: done.length === 1 ? 'Updated a to-do' : `Updated ${done.length} to-dos`, output: done.join(' · ') } }
      }
    }
  ]
}

const sideName = (b: BesideChat): string => (b.kind === 'claude' ? 'Claude Code chat' : 'ChatGPT chat')

const SIDE_INSTRUCTIONS = (b: BesideChat): string =>
  `Beside this chat, the user has a ${sideName(b)} open${b.title ? ` ("${b.title}")` : ''}.${b.kind === 'claude' ? ' Claude Code is a coding agent working in a project folder on the user’s PC: it can read and change files and run commands.' : ''} Only when the user asks you to send, hand over, pass on or ask something of that chat: first call side_chat_context to see what it already knows, then call send_to_side_chat once with a message written for it. Send only what it needs and does not have yet (no recap of what it already knows), but make the message complete on its own: the goal, the decisions and details it must follow, and what you want it to do or answer. Afterwards tell the user briefly what you sent. Never send anything the user did not ask for.`

function sideTools(b: BesideChat, chatTitle: string): LocalTool[] {
  return [
    {
      name: 'side_chat_context',
      description: `See what the ${sideName(b)} beside this one already knows: its title and its last turns.`,
      parameters: { type: 'object', properties: {} },
      label: () => `Looking at the ${sideName(b)}…`,
      run: async () => ({ output: chatDigest(b.chatId) })
    },
    {
      name: 'send_to_side_chat',
      description: `Send a message to the ${sideName(b)} beside this one. It arrives there as a message and that chat answers it right away.`,
      parameters: {
        type: 'object',
        properties: { message: { type: 'string', description: 'The message, written for that chat: only what it needs, complete on its own.' } },
        required: ['message']
      },
      label: () => `Sending to the ${sideName(b)}…`,
      run: async (args) => {
        const message = String(args['message'] ?? '').trim()
        if (!message) return { output: JSON.stringify({ error: 'message is empty' }) }
        deliverToSide({ pane: b.pane, from: { chat: chatTitle, text: message, kind: 'side', sender: 'chatgpt' } })
        return { output: JSON.stringify({ sent: true }), run: { kind: 'side', title: `Sent to the ${sideName(b)}`, output: message } }
      }
    }
  ]
}

/** An SVG the model wrote, made safe to show as a picture (an <img> never runs scripts, but keep the file clean). */
export function cleanSvg(raw: string): string {
  let svg = raw.trim().replace(/^```(?:svg|xml)?\s*/i, '').replace(/```$/, '').trim()
  const start = svg.search(/<svg[\s>]/i)
  const end = svg.toLowerCase().lastIndexOf('</svg>')
  if (start < 0 || end < 0) throw new Error('That is not an SVG (it must start with <svg and end with </svg>).')
  svg = svg.slice(start, end + 6)
  svg = svg.replace(/<script[\s\S]*?<\/script>/gi, '').replace(/\son\w+\s*=\s*("[^"]*"|'[^']*')/gi, '')
  if (!/\sxmlns=/.test(svg.slice(0, 200))) svg = svg.replace(/<svg/i, '<svg xmlns="http://www.w3.org/2000/svg"')
  if (svg.length > 400_000) throw new Error('The SVG is too large (over 400 KB).')
  return svg
}

const IMAGE_INSTRUCTIONS = (model: boolean): string =>
  model
    ? `Pictures: when the user asks you to make an image, picture, photo, illustration, logo, icon, poster, artwork or a mockup of a screen or page, call generate_image with a detailed prompt (subject, style, composition, colours, any exact text in quotes). It uses the image model the user chose and each picture is billed to the user's own API key, so make one picture per request unless they ask for more, and pick quality "low" for quick drafts. Use draw_picture instead when they ask for a vector/SVG or a simple flat graphic. A mockup is a picture: do not open the design kit for it. When the user attached pictures for it to follow (screenshots, the current design), set use_attached_pictures. Keep using chart and mermaid blocks for charts and diagrams. The picture is shown to the user automatically: do not describe it at length or paste links.`
    : `Pictures: when the user asks you to make an image, picture, illustration, logo, icon, poster or artwork, call draw_picture with a complete, polished SVG (viewBox set, no external images or fonts, text in the user's language). Aim for good design: clear shapes, a pleasing palette, balanced layout. You cannot make photos or photorealistic art; if they want that, say so briefly and mention that adding an API key in the Market (Image generation) lets Plotter use an image model (OpenAI or Google). Keep using chart, mermaid and ui blocks for charts, diagrams and UI mockups. The picture is shown to the user automatically.`

/** The pictures capability's line, with an image model and without one. */
const PICTURES_BRIEF = "a picture (photo, illustration, logo, icon, poster, artwork, an image of a screen) from the user's image model, or as SVG: when they ask for one"
const PICTURES_BRIEF_SVG = 'a picture (illustration, logo, icon, poster, artwork) drawn as SVG: when they ask for one'

function imageTools(model: boolean, attached: () => string[] = () => []): LocalTool[] {
  const tools: LocalTool[] = [
    {
      name: 'draw_picture',
      description: 'Show the user a picture you draw yourself as SVG (icons, logos, illustrations, banners, simple art).',
      parameters: {
        type: 'object',
        properties: {
          title: { type: 'string', description: 'A short name for the picture.' },
          svg: { type: 'string', description: 'The complete SVG document, from <svg to </svg>.' }
        },
        required: ['title', 'svg']
      },
      label: () => 'Drawing the picture…',
      run: async (args) => {
        const title = String(args['title'] ?? 'Picture').slice(0, 80)
        try {
          const svg = cleanSvg(String(args['svg'] ?? ''))
          return {
            output: JSON.stringify({ shown: true }),
            run: { kind: 'image', title: `Drew ${title}`, figures: [`data:image/svg+xml;base64,${Buffer.from(svg, 'utf8').toString('base64')}`] }
          }
        } catch (e) {
          return { output: JSON.stringify({ error: e instanceof Error ? e.message : String(e) }) }
        }
      }
    }
  ]
  if (model)
    tools.push({
      name: 'generate_image',
      description: "Make a picture with the user's chosen image model (billed to their API key).",
      parameters: {
        type: 'object',
        properties: {
          prompt: { type: 'string', description: 'A detailed description of the picture.' },
          size: { type: 'string', enum: ['auto', '1024x1024', '1536x1024', '1024x1536'], description: 'Square, landscape or portrait.' },
          quality: { type: 'string', enum: ['low', 'medium', 'high'], description: 'Leave out to use the user’s default.' },
          transparent: { type: 'boolean', description: 'A transparent background (for logos and stickers).' },
          use_attached_pictures: { type: 'boolean', description: 'Give the image model the pictures attached in this chat (screenshots, sketches, the current design) to follow.' }
        },
        required: ['prompt']
      },
      label: () => 'Making the picture… (this takes up to a minute)',
      run: async (args, signal) => {
        const prompt = String(args['prompt'] ?? '')
        try {
          const png = await generateWithKey(
            {
              prompt,
              size: args['size'] as string | undefined,
              quality: args['quality'] as string | undefined,
              transparent: !!args['transparent'],
              ...(args['use_attached_pictures'] ? { references: attached() } : {})
            },
            signal
          )
          return { output: JSON.stringify({ shown: true }), run: { kind: 'image', title: 'Made a picture', code: prompt, figures: [png] } }
        } catch (e) {
          const why = e instanceof Error ? e.message : String(e)
          return { output: JSON.stringify({ error: why }), run: { kind: 'image', title: 'The picture could not be made', error: why } }
        }
      }
    })
  return tools
}

/** The pictures attached in the chat, newest first (at most 6), for the image model to follow. */
function chatPictures(req: SendRequest): string[] {
  const out: string[] = []
  for (const h of [...req.history].reverse()) for (const a of h.attachments ?? []) if (a.kind === 'image' && a.data.startsWith('data:image/') && out.length < 6) out.push(a.data)
  return out
}

/** All files attached anywhere in the chat that Python can open. */
function chatFiles(req: SendRequest): Attachment[] {
  const seen = new Map<string, Attachment>()
  for (const h of req.history) for (const a of h.attachments ?? []) if (a.raw || a.kind === 'text') seen.set(a.name, a)
  return [...seen.values()]
}

const KIT_INSTRUCTIONS = (brief: string): string => `${brief}
Whenever you build anything visual in code (ui blocks, HTML, CSS, app code), follow the kit's guideline skills (open them with open_skill) without being reminded and reuse its components, changing only their CSS variables for a variation. Components come at three levels: elements (one piece), patterns (made of elements) and features (pieces that behave).
${KIT_GUIDE}
${KIT_TAGS_GUIDE}
For where, name the place (e.g. "ui block: pricing page", "reply"). Do not mention the kit in replies that have nothing to do with design.
In this chat there is no kit_record_use call: instead, when you used kit components, end your reply with a block Plotter reads and hides (it records the uses), as the very last thing, after everything else:
\`\`\`kit-uses
[{"name": "<component>", "how": "as-is | variant | adapted | other-use", "where": "<place>", "variant": "<if one>", "note": "<adapted: what changed; other-use: the situation>"}]
\`\`\``

/** The uses a reply lists in its kit-uses block (the JSON array), or none. */
export function kitUsesIn(text: string): Record<string, unknown>[] {
  const m = /```[ \t]*kit-uses[ \t]*\n([\s\S]*?)(```|$)/i.exec(text)
  if (!m) return []
  try {
    const list = JSON.parse(m[1]!.trim()) as unknown
    return Array.isArray(list) ? (list.filter((x) => x && typeof x === 'object') as Record<string, unknown>[]) : []
  } catch {
    return []
  }
}

/** The design-kit tools (private kitOps), the same ones Claude Code gets. */
function kitTools(kit: Kit, brandId: string | undefined, chatId: string, chatTitle: string, afterReply: ((text: string) => { title: string; output: string } | void)[]): LocalTool[] {
  // recording and saving need no answer back: called together with the written reply, they end it (no extra round)
  const FINAL = ['kit_record_use', 'kit_save_component']
  // uses are recorded from the reply's kit-uses block (no call, so no round), not with kit_record_use
  return kitToolSpecs()
    // know-how tools come with the skills (open_skill), not with the kit's look
    .filter((t) => t.name !== 'kit_record_use' && !t.name.startsWith('kit_perf_') && !t.name.startsWith('skill_'))
    .map((t) => ({
    name: t.name,
    description: t.description,
    parameters: t.parameters,
    ...(FINAL.includes(t.name) ? { final: true } : {}),
    label: () => t.label,
    run: async (args) => {
      // ChatGPT's previews get kit CSS from kit tags, so it is given the markup only
      const out = runKitTool(kit.id, t.name, t.name === 'kit_component' && KIT_TAGS_GUIDE ? { ...args, markup_only: true } : args, { by: 'ChatGPT', chatId, chatTitle, ...(brandId ? { brandId } : {}), afterReply: (job) => void afterReply.push(job) })
      return { output: out.output, ...(out.card ? { run: { kind: 'kit' as const, title: out.card.title, output: out.card.output } } : {}) }
    }
  }))
}

/** What the user picked in the + menu for their latest message, as instructions for this reply. */
function modeInstructions(req: SendRequest, imageModel: boolean): string {
  const m = req.modes
  if (!m) return ''
  const out: string[] = []
  if (m.image)
    out.push(
      `The user chose "Image generation" for their latest message: answer it by making a picture now with ${imageModel ? 'generate_image (or draw_picture if they ask for a vector or flat graphic)' : 'draw_picture'}, following what they describe. If they attached a picture, use it as the reference.`
    )
  if (m.search) out.push('The user chose "Web search" for their latest message: search the web before answering, and cite what you found.')
  if (m.tools?.length)
    out.push(`The user picked these tools for their latest message: ${m.tools.map((t) => t.name).join(', ')}. Use them to answer it.`)
  return out.join('\n')
}

/** Where a role sits in the user's company: who it reports to and who reports to it. */
function teamLine(r: RoleEntity, companyId?: string): string {
  const t = roleTeam(r, companyId)
  if (!t) return ''
  return [
    `You work at ${getCompany(companyId).name}.`,
    t.manager ? `You report to ${t.manager}.` : '',
    t.reports.length ? `Reporting to you: ${t.reports.join(', ')}. Keep their work in mind, and say when something is theirs to do.` : '',
    t.relations.length ? `How you work with the others: ${t.relations.join(' ')} Act on these: say when to hand something on, or what the other role would check.` : ''
  ]
    .filter(Boolean)
    .join(' ')
}

/** A member's part in a team chat: the purpose, the others, who to speak to, and what to do now. */
function TEAM_PROMPT(r: RoleEntity, chat: Chat, _req: SendRequest): string {
  const others = (chat.team?.members ?? []).filter((id) => id !== r.id).map((id) => getRole(id)).filter((x): x is RoleEntity => !!x)
  return [
    `This is a team chat at ${getCompany(companyIdOf(chat)).name}. Its purpose: ${chat.team?.purpose ?? chat.title}`,
    others.length ? `The other members:\n${others.map((o) => memberLine(o, companyIdOf(chat))).join('\n')}` : '',
    chat.team?.mode === 'tag'
      ? 'Members answer only when a message is for them (they are tagged, or it is about their job). Tag another member with @Name only when you need something from them or what you did changes their work, and say exactly what; otherwise tag nobody. A Claude Code member works in the project folder: it changes the code and runs it, and posts what it did.'
      : '',
    `You speak only as ${r.name}, in your own message: never write another member's lines or pretend to be them.`,
    'Write it like a message in a group chat: no greeting, and do not start with your own name or "X here" (the chat already shows who is talking, and who you are speaking to).',
    chat.team?.mode === 'tag'
      ? 'Do your part for real (the actual text, design, numbers or review, not a plan to do it), and keep the talk around it short.'
      : 'Do your part of the work for real (the actual text, design, code, numbers or review, not a plan to do it). Keep the talk around it short. End by saying plainly what you hand to whom, or what you need and from whom.',
    'Post a whole code block or document only when it is new, or when you are asked for the complete final version. For a fix or a review, show just what changes (the changed lines, or a short list), not everything again.',
    "Ask others only for what their tools let them do (each member's tools are listed). A check nobody here can run (in a real browser, on a phone, with a screen reader) is for the user: say so once and do not pass it around."
  ]
    .filter(Boolean)
    .join('\n')
  // what changes every turn (who to speak to, what is needed now) goes last in the input, not here, so the
  // instructions and the earlier conversation stay the same from turn to turn and can be cached
}

/**
 * A team chat's history as one member sees it: its own replies as its own, everyone else's as messages to it,
 * older code left out (only the latest version is kept), and this turn's ask from the facilitator last.
 */
function teamHistory(history: SendRequest['history'], me: string, req: SendRequest, tagMode = false): SendRequest['history'] {
  const FENCE = /```[\s\S]*?(```|$)/g
  let latestCode = -1
  history.forEach((h, i) => {
    if (h.text.includes('```')) latestCode = i
  })
  const items = history.map((h, i) => {
    const text = i < latestCode ? h.text.replace(FENCE, '[code left out: an earlier version; the latest is further down]') : h.text
    if (h.role === 'assistant' && h.speaker === me) return { ...h, text }
    const who = h.role === 'user' ? 'The user' : (getRole(h.speaker)?.name ?? 'A member')
    return { ...h, role: 'user' as const, text: `[${who}]\n${text.replace(/\[\[tool:[^\]]+\]\]/g, '').trim()}` }
  })
  const to = req.speakTo && req.speakTo !== 'you' ? `Speak to ${req.speakTo}, by name.` : 'Speak to the user.'
  if (tagMode) {
    const by = req.speakTo && req.speakTo !== 'you' ? req.speakTo : 'the user'
    return [...items, { role: 'user', text: `[Plotter] ${by === 'the user' ? 'The message above is for you' : `${by} tagged you`}: answer ${by}.${req.teamNote ? ` What to look at: ${req.teamNote}` : ''}` }]
  }
  return [...items, { role: 'user', text: `[Facilitator] Your turn. ${to}${req.teamNote ? ` What is needed from you now: ${req.teamNote}` : ''}` }]
}

/** A role's job, said to ChatGPT before everything else. */
const ROLE_PROMPT = (r: RoleEntity, companyId?: string): string =>
  [
    `In this chat you are "${r.name}"${r.tagline ? `: ${r.tagline}` : ''}. This is your name and identity here: introduce yourself by it, not as Plotter or ChatGPT.`,
    r.purpose,
    r.responsibilities.length ? `You are responsible for:\n${r.responsibilities.map((x) => `- ${x}`).join('\n')}` : '',
    r.boundaries ? `You do not: ${r.boundaries}` : '',
    r.style ? `How you talk: ${r.style}` : '',
    teamLine(r, companyId),
    `Your tools: ${r.tools.length ? r.tools.map((t) => ROLE_TOOL_INFO[t].label).join(', ') : 'none (answer from what you know)'}.${r.skillIds?.length ? ' Your skills are in these instructions (a list to open from, or already open): follow the one that matches a job, as a professional follows their own practice.' : ''} Stay in this role in every reply. When asked for something outside it, say so in a line and help as far as the role allows, or say who or what would be better placed.`,
    // Plotter's own locked roles cannot be given tools, so they are not asked to wish for any
    lockedRole(r) ? '' : wishLine(r)
  ]
    .filter(Boolean)
    .join('\n')

/** How a role says it lacked a tool: a note at the end of its reply that Plotter records (on the Roles page) and hides. */
function wishLine(r: RoleEntity): string {
  const missing = (Object.keys(ROLE_TOOL_INFO) as RoleTool[]).filter((t) => !r.tools.includes(t) && !OWN_ROLE_TOOLS.includes(t))
  return `If a tool you do not have would clearly have made this reply better${missing.length ? ` (you do not have: ${missing.map((t) => `${t} = ${ROLE_TOOL_INFO[t].label}`).join(', ')})` : ''}, or one Plotter does not offer at all (e.g. testing in a real browser), end your reply with a block Plotter reads and hides, as the very last thing:
\`\`\`role-wish
[{"tool": "<the id above, or a short name for a tool Plotter does not have>", "why": "<one line: what it would have let you do here>"}]
\`\`\`
Only when it truly would have helped this reply, not by habit.`
}

/** The tools a reply says it wished for, from its role-wish block. */
export function roleWishesIn(text: string): { tool: string; why: string }[] {
  const m = /```[ \t]*role-wish[ \t]*\n([\s\S]*?)(```|$)/i.exec(text)
  if (!m) return []
  try {
    const list = JSON.parse(m[1]!.trim()) as unknown
    return Array.isArray(list) ? list.filter((x) => x && typeof x === 'object').map((x) => ({ tool: String((x as Record<string, unknown>)['tool'] ?? ''), why: String((x as Record<string, unknown>)['why'] ?? '') })) : []
  } catch {
    return []
  }
}

/** How a reply notes what the chat settled: a block at its end that Plotter reads, hides and shows in the Decided panel. */
export const DECIDE_NOTE = `When this exchange settles something (the user decides, chooses or agrees to a direction, rule, scope, number or name), end the reply with this block, the very last thing (Plotter hides it and shows it in the Decided panel by topic; a project's chats share the list):
\`\`\`decided
[{"topic": "<1 to 2 words, reusing a listed one when it fits>", "text": "<the decision, one short line>", "why": "<optional, a few words>", "replaces": "<optional: id of a listed decision this changes>"}]
\`\`\`
- Dropping a listed decision the user went back on: {"undo": "<its id>"}.
- Only what was decided or agreed: never open suggestions or your proposals still waiting for a yes.
- A lasting fact about the user that helps in any chat (a preference, their setup, who they are, what they work toward) or anything they ask you to remember: the same block with "about": "you" (the About you list every chat reads); never passwords, money or health details unless asked. Use what is known about them naturally; list it only when asked.`

/** How a chat notes an untested idea for the Lab: a block at the end of its reply that Plotter records and hides. */
const LAB_NOTE = `When your reply proposes, or the user suggests, a way of doing something whose effect is uncertain until tried (faster, cheaper, better for people, more reliable…) and a test would settle it, end the reply with this block, the very last thing (Plotter hides it):
\`\`\`lab-idea
{"title": "<short name>", "claim": "<what should happen, so a test can settle it>", "consider": ["<what might also matter>"]}
\`\`\`
Not for facts, opinions or routine answers; at most one.`

/** The untested idea a reply noted, from its lab-idea block. */
export function labIdeaIn(text: string): { title: string; claim: string; consider?: string[] } | null {
  const m = /```[ \t]*lab-idea[ \t]*\n([\s\S]*?)(```|$)/i.exec(text)
  if (!m) return null
  try {
    const j = JSON.parse(m[1]!.trim()) as Record<string, unknown>
    const consider = Array.isArray(j['consider']) ? (j['consider'] as unknown[]).map(String) : []
    return { title: String(j['title'] ?? ''), claim: String(j['claim'] ?? ''), ...(consider.length ? { consider } : {}) }
  } catch {
    return null
  }
}

/** Tools that change the user's things: in a Lab test they answer as if done and change nothing. */
const WRITES = new Set(['prototype_edit', 'sample_save', 'research_save', 'flow_edit', 'browser_open', 'browser_click', 'browser_type', 'browser_scroll', 'browser_back', 'study_save', 'library_keep', 'skill_pick', 'kit_save_component', 'kit_record_use', 'send_to_side_chat', 'generate_image', 'draw_picture', 'draw_steps', 'change_steps', 'remove_steps', 'link_steps', 'measure', 'add_ideas', 'make_copy', 'set_goal', 'use_tree', 'retire_tree', 'workflow_tip'])
function dryRun(t: LocalTool): LocalTool {
  if (WRITES.has(t.name)) return { ...t, run: async () => ({ output: JSON.stringify({ ok: true, note: 'Lab test: nothing was saved or sent.' }) }) }
  if (t.name === 'open_capability')
    return {
      ...t,
      run: async (args, signal) => {
        const r = await t.run(args, signal)
        return r.addTools ? { ...r, addTools: r.addTools.map(dryRun) } : r
      }
    }
  return t
}

/** A reply run by the Lab: no chat of the user's is touched, nothing is saved, its calls carry the Lab's tag. */
export interface LabReply {
  tag: string
  /** A team test's own (unsaved) team chat. */
  chat?: Chat
}

/** A capability loaded on demand: one line always, its guide and tools only once a reply opens it. */
export interface Capability {
  name: string
  brief: string
  guide?: string
  tools?: LocalTool[]
  /** Its guide and tools made when it is opened (a plugin's or the market's servers are connected only then). */
  load?: () => Promise<{ guide: string; tools: LocalTool[] }>
  /** What the reply shows while it opens. */
  label?: string
  /** Opening it is kept as a card (a plugin used), so it stays open for the next few replies. */
  card?: string
  /** What it holds now, read when it is opened (not with every message) and handed over with the guide, saving a round
   * (the browser: the video the pane shows, read, with its pictures). */
  now?: () => string | Promise<string | { text: string; images?: string[] }>
  /** Opening it adds the service's web search for the rest of the reply. */
  web?: boolean
}

/**
 * Web search on demand: the service's search tool costs about 4.4k input tokens on every round it is offered, used or
 * not (debug:cacheProbe: 7.0k a round without it, 11.5k with it), and few replies search, so a reply opens it when
 * it needs it.
 */
const webCapability = (): Capability => ({
  name: 'web_search',
  label: 'Opening web search…',
  brief: 'web search and pages: a link given, anything current (news, prices, versions, releases, people), or a fact to check',
  guide: WEB_INSTRUCTIONS,
  tools: [pagePicturesTool()],
  web: true
})

/** Web search for a reply: on from its first round, offered as a capability, or not at all. */
type WebMode = 'on' | 'open' | 'off'
const webMode = (allowed: boolean, wanted: boolean, messages: Chat['messages']): WebMode =>
  wanted || (allowed && keepSearching(messages)) ? 'on' : allowed ? 'open' : 'off'

const CAPABILITIES_PROMPT = (caps: Capability[]): string =>
  `Capabilities: open with open_capability before you need it, all this reply needs at once (with its skills): each step resends everything:
${caps.map((c) => `- ${c.name}: ${c.brief}.`).join('\n')}`

/** Opens a capability: returns its guide, and its tools become callable for the rest of the reply. */
function openCapability(caps: Capability[]): LocalTool {
  return {
    name: 'open_capability',
    description: `Load one of these for the rest of this reply: its instructions and its tools. ${caps.map((c) => c.name).join(', ')}.`,
    parameters: {
      type: 'object',
      properties: {
        name: { type: 'string', enum: caps.map((c) => c.name) }
      },
      required: ['name']
    },
    label: (args) => caps.find((c) => c.name === args['name'])?.label ?? 'Opening your tools…',
    run: async (args) => {
      const found = caps.find((x) => x.name === args['name'])
      if (!found) return { output: JSON.stringify({ error: `Open one of: ${caps.map((x) => x.name).join(', ')}` }) }
      const c = found.load ? { ...found, ...(await found.load()) } : found
      const tools = c.tools ?? []
      const held = c.now ? await c.now() : ''
      const now = typeof held === 'string' ? held : held.text
      const images = typeof held === 'string' ? [] : (held.images ?? [])
      return {
        output: `${c.guide ?? ''}${now ? `\n\n${now}` : ''}${tools.length ? `\n\nIts tools are now available: ${tools.map((t) => t.name).join(', ')}${c.web ? ', and web search' : ''}.` : ''}`,
        ...(tools.length ? { addTools: tools } : {}),
        ...(c.web ? { addWebSearch: true } : {}),
        ...(images.length ? { images } : {}),
        ...(c.card ? { run: { kind: 'market' as const, title: PLUGIN_OPENED, output: c.card } } : {})
      }
    }
  }
}

/** One labelled piece of a reply's set-up: an instruction text or a tool (so its cost can be measured). */
export interface SetupPart {
  name: string
  text: string
}

/**
 * Everything a ChatGPT reply is set up with: the instruction parts and the tools, each labelled. reply() sends
 * them; the dev server reports their sizes (debug:setup), so what every message carries can be measured.
 */
export async function buildSetup(req: SendRequest, lab?: LabReply): Promise<{ parts: SetupPart[]; tools: (LocalTool & { pack: string })[]; webSearch: boolean; afterReply: ((text: string) => { title: string; output: string } | void)[]; role?: RoleEntity; team: string; chat?: Chat; pictures?: string[]; study?: boolean }> {
  const f = readFeatures()
  const chat = lab ? lab.chat : getChat(req.chatId)
  // a role decides which tools its chats get (the user's own picks for one message still count)
  // a generic role, as this project uses it: the tools the project picked, and what is different here
  // a guest called into the chat answers as its role: the Workflow mapper (Plotter's own role, with its ability and skill)
  const guestRole = req.guest?.id === 'workflow' && !lab ? workflowMapper() : undefined
  const base = guestRole ?? getRole(req.asRole ?? chat?.roleId)
  // Plotter's locked roles are used as they ship (a project does not change their tools)
  const dep = base && !lockedRole(base) ? roleInProject(chat?.projectId, base.id) : undefined
  // in a project, the role uses the part of its own skills and tools the project picked (all of them if it picked none)
  const role =
    base && dep
      ? {
          ...base,
          tools: dep.tools,
          purpose: dep.notes ? `${base.purpose}\nIn this project: ${dep.notes}` : base.purpose,
          ...(dep.skillIds ? { skillIds: dep.skillIds.filter((x) => base.skillIds?.includes(x)) } : {}),
          ...(dep.marketIds ? { marketIds: dep.marketIds.filter((x) => base.marketIds?.includes(x)) } : {})
        }
      : base
  const can = (t: RoleTool, otherwise: boolean): boolean => (role ? role.tools.includes(t) : otherwise)
  // a chat started from a Lab suggestion's Build (its brief and tools come below); a buy or build looks up prices
  const building = !lab && chat?.build ? getIdea(chat.build) : undefined
  // a chat the Study box started plays the thing as its people do: with Python it solved a puzzle game's boards in code
  // and entered each answer at once, so the moves where the game answers (a cat landing, a wrong tap) went unwatched
  // it stays one only until its study is kept: after that it talks about making their own, with the usual set-up
  const study = ((req.history.length ? req.history : (chat?.messages ?? [])).find((h) => h.role === 'user')?.text.startsWith(STUDY_ASK) ?? false) && !(chat?.messages ?? []).some((m) => m.toolRuns?.some((r) => r.title === STUDY_KEPT))
  // a study reads through the browser its method brings, so it gets no web search; elsewhere it is on from the first
  // round where it is clearly wanted (the Search mode, research, a decide build) or where this chat's searches make
  // keeping it cheaper than opening it again (keepSearching), and otherwise offered as a capability a reply opens
  // the Overseer checking a step records a short verdict in one call: it opens nothing, draws nothing and decides nothing
  const checking = !!req.follow?.check
  const web = study || checking ? 'off' : webMode(can('web', f.webSearch), !!req.research || !!req.modes?.search || (building?.plan?.becomes ?? building?.becomes) === 'decide', chat?.messages ?? [])
  const webSearch = web === 'on'
  const tools: (LocalTool & { pack: string })[] = []
  const parts: SetupPart[] = []
  // things to do once the reply is finished, with its text (e.g. a kit component saved from the reply's ui block)
  const afterReply: ((text: string) => { title: string; output: string } | void)[] = []
  const add = (name: string, text: string): void => void (text && parts.push({ name, text }))
  const use = (pack: string, list: LocalTool[]): void => void tools.push(...list.map((t) => ({ ...t, pack })))
  // a study saves its findings with a tool and a check is a short verdict: neither has used the drawn formats
  add('base', checking ? CHECK_BASE : study ? `${INSTRUCTIONS_INTRO}\n\n${PLAIN_FORMAT}` : FULL_INSTRUCTIONS)
  // a build without roles: the Workflow mapper's own set-up in one
  if (req.guest?.id === 'workflow' && !lab && !guestRole) return guestSetup(req, chat ?? undefined, webMode(f.webSearch, !!req.modes?.search, chat?.messages ?? []))
  if (role && !checking) add('role', ROLE_PROMPT(role, companyIdOf(chat)))
  const team = req.asRole && role && chat?.team ? TEAM_PROMPT(role, chat, req) : ''
  add('team', team)
  if (webSearch) {
    add('web', WEB_INSTRUCTIONS)
    use('web', [pagePicturesTool()])
  }
  // the Workflow diagrams ability: its guide, and its tools on the chat's workflow (only where a guest has one)
  // its method (the workflow-mapping skill) is needed in nearly every reply and never changes, so it is sent with
  // the guide, where it stays cached, rather than opened with open_skill (a whole extra round each reply)
  let ownSkill: string | undefined
  if (role && role.tools.includes('workflow') && req.guest) {
    const method = role.skillIds?.includes(WORKFLOW_SKILL) ? openNow(WORKFLOW_SKILL) : ''
    if (method) ownSkill = WORKFLOW_SKILL
    add('workflow', method ? `${WORKFLOW_GUIDE}

Your skill ${WORKFLOW_SKILL}, already open (follow it):
${method}` : WORKFLOW_GUIDE)
    use('workflow', workflowTools(req.guest.workflowId, req.guest.copyId))
    add('trees', treesFor(req, chat ?? undefined))
  }
  if (can('python', f.python) && !study) {
    add('python', PYTHON_INSTRUCTIONS)
    use('python', [pythonTool(() => chatFiles(req))])
  }
  // large or only-sometimes-needed capabilities are not sent with every message: the model sees one line about
  // each and opens it (open_capability) the first time a reply needs it
  const lazy: Capability[] = web === 'open' ? [webCapability()] : []
  const connected = can('connectors', true) ? await connectorTools() : { tools: [], instructions: '' }
  if (connected.tools.length)
    lazy.push({
      name: 'connected_apps',
      label: 'Opening your connected apps…',
      brief: `the user's connected apps (${connected.tools.map((t) => t.name).join(', ')}): their own email, schedule, files or notes`,
      guide: connected.instructions,
      tools: connected.tools
    })
  // a role with its own tools gets only those; others (and roles from before) keep the all-or-nothing switch
  const roleTools = role?.marketIds?.length ? role.marketIds : undefined
  // a plugin reaches a reply as one unit: one line each, its guide, skills and tools only once opened (its servers
  // are connected then, not on every reply); its tools leave the market's list and its skills the skills list
  const plugins = !roleTools && can('market', true) ? pluginCapabilities() : []
  const pieces = pluginPieces()
  if (req.modes?.tools?.length) {
    // tools the user picked for this message: there from the start
    const market = await marketTools()
    add('market', market.instructions)
    use('market', market.tools)
  } else if (roleTools || can('market', true)) {
    // the market's other tools: one line, connected only when a reply opens them
    const market = marketCapability(roleTools, roleTools ? undefined : pieces.tools)
    if (market) lazy.push(market)
  }
  lazy.push(...plugins)
  // the browser pane beside the chat: opened when a reply needs it (its tools act on the user's own browser)
  const browser = can('browser', true) ? browserToolSpecs() : []
  const browserTools: LocalTool[] = browser.map((t) => ({
    name: t.name,
    description: t.description,
    parameters: t.parameters,
    label: t.label,
    run: async (args: Record<string, unknown>, signal: AbortSignal, progress?: (label: string) => void) => {
      // clicking and typing ask first when the browser's approval level says so (Market › Plugins › Browser)
      const ok = await approveCall(builtinApprovals()['browser'], browserRisk(t.name), { who: role?.name ?? 'ChatGPT', tool: 'Browser', what: t.label(args), args: JSON.stringify(args, null, 2).slice(0, 2000) }, signal)
      if (!ok) return { output: 'The user did not allow this.' }
      const out = await forChat(req.chatId, () => t.run(args, 'ChatGPT', progress))
      return { output: out.text, ...(out.images?.length ? { images: out.images } : {}) }
    }
  }))
  if (browser.length)
    lazy.push({
      name: 'browser',
      label: 'Opening the browser…',
      brief: "the browser pane beside the chat (the user's own): to look at, check or do something on a page there, or the page they have open; plain look-ups: web_search",
      guide: BROWSER_GUIDE,
      // the video the pane shows comes read (a question about it is why it is opened): no round of its own to read it
      now: async () => {
        const seen = await forChat(req.chatId, () => paneVideo(role?.name ?? 'ChatGPT'))
        return seen ? { text: `The video open in the pane, read now (browser_video gave this; read another one only if the user means it):\n${seen.text}`, ...(seen.images?.length ? { images: seen.images } : {}) } : ''
      },
      tools: browserTools
    })
  // the terminal panel beside the chat: one line while it has tabs; what is on screen comes only when a reply opens it
  if (TERMINAL && hasTerminals())
    lazy.push({
      name: 'terminal',
      label: 'Reading the terminal…',
      brief: 'the terminal panel (PowerShell): what the user ran or sees there ("this error", "did it pass?")',
      guide: "What is on screen in the user's terminal, read now. You can read it, never type into it: for the user to run something, give the command as a one-line ```powershell block, which gets a Run button that types it there.",
      now: () => readTerminal(),
      tools: [
        {
          name: 'terminal_read',
          description: 'Read the terminal again: another tab (its name or id) or more lines.',
          parameters: { type: 'object', properties: { tab: { type: 'string' }, lines: { type: 'number', description: 'How many of the last lines (default 80, at most 400).' } } },
          label: () => 'Reading the terminal…',
          run: async (args: Record<string, unknown>) => ({ output: readTerminal({ ...(typeof args['tab'] === 'string' ? { tab: args['tab'] } : {}), ...(typeof args['lines'] === 'number' ? { lines: args['lines'] } : {}) }) })
        }
      ]
    })
  // the user's workflows, like a team's planner: one line, opened when a job starts, a step is done or something goes
  // wrong (never in a chat already following one, drawing one, checking or studying)
  const planners = !req.follow && !req.guest && !study && !lab && can('workflow', true) ? workflowsBrief() : ''
  if (planners)
    lazy.push({
      name: 'workflows',
      label: 'Opening your workflows…',
      brief: planners,
      guide: 'Look up only the part that matters now (the step, its tips, the next one). Add a mistake the user points out as a tip on its step at once, saying what to do next time.',
      now: () => plannerNow(),
      tools: plannerTools(() => chat?.title ?? 'a chat')
    })
  // skills: their names and descriptions always (as in ChatGPT); a skill's instructions only when opened
  // a role with its own skills sees only those (and pays only for their lines); others keep the switch
  const roleSkills = role?.skillIds?.filter((id) => id !== ownSkill)
  // a role's own method (the Workflow mapper's) is not for other chats to open: it cost them a round and pulled them off topic
  // the project's kits' guidelines are skills too (they load with files): listed wherever the kit is allowed
  const kitSkills = can('kit', true) ? { ...(chat?.projectId ? { projectId: chat.projectId } : {}) } : undefined
  // a chat started from a Lab suggestion's Build: its brief says the format and the saving tool, so the how-to skills
  // are left out (listed, it opened skill-creator first: two rounds, about 21k input tokens), and so is get-capability,
  // whose recipe the Build is already making (listed, a capability's Build opened it first: a round of about 10.6k)
  const skip = role?.skillIds?.length ? [] : [WORKFLOW_SKILL, ...(building ? ['skill-creator', 'plugin-creator', 'get-capability'] : [])]
  // a chat the Study box started follows a study method: the learning skill (opened beside it, about 6 KB a round) and
  // research-product (opened beside study-game, it watched a video of a game that was open to play) are refused rather
  // than left out, so the list stays the same and cached
  const refuse: Record<string, string> = study ? Object.fromEntries(STUDY_REFUSED.map((id) => [id, 'This chat is a study: follow the study method that fits (it plays or reads the thing itself).'])) : {}
  // a plugin's skills come with the plugin (opened as one): not listed on their own; a switched-off plugin's are refused
  for (const id of pieces.offSkills) refuse[id] = 'Its plugin is switched off.'
  // in a project whose real build is Claude Code's, a "build it" opened every guideline skill and wrote the whole game into
  // its reply (about 4 minutes and 382k tokens): there the guideline skills are refused with the way on, so the hand-off
  // holds whatever the model makes of its note (Claude Code follows the guidelines itself)
  const project = chat ? projectContext(chat) : null
  const stack = project && can('project', true) ? stackChatTools(req.chatId) : []
  if (stack.length && !chat?.team && !role) for (const id of GUIDELINE_SKILLS) refuse[id] = BUILD_REAL_REFUSED
  // a study carries only what a study uses (its methods; no design kit, pictures, canvas, Lab, guests, Decided or
  // connected apps): each part was sent again on every one of a study reply's ~13 rounds
  const skills = skillSetup(study ? STUDY_SKILLS : role?.skillIds?.length ? (roleSkills ?? []) : can('skills', true) ? undefined : [], role?.skillIds?.length ? skip : [...skip, ...pieces.skills], study ? undefined : kitSkills, req.chatId, refuse, lendBrowser(browserTools, req.chatId))
  if (skills) {
    add('skills-always', skills.always)
    add('skills', skills.instructions)
    use('skills', skills.tools)
    // a skill the chat used stays open while keeping it costs less than opening it again (keepOpen: its size against
    // a round of this chat, and how often it is used): sent already open (after the history: it changes as the talk
    // does) with its tools, rather than opened again with a round of its own each reply
    const open = skills.tools.find((t) => t.name === 'open_skill')
    // (not one this chat leaves out: a Build chat that opened get-capability before it was left out would keep it open)
    // (a skill that keeps skills itself opens first, so skill-creator kept open beside it is refused: it is not needed)
    const recent = usedBefore(chat?.messages ?? [])
      .filter((name) => !skip.includes(name))
      .sort((a, b) => Number(KEEPS_SKILLS.includes(b)) - Number(KEEPS_SKILLS.includes(a)))
    if (open && recent.length) {
      const opened: string[] = []
      for (const name of recent) {
        const r = await open.run({ name }, new AbortController().signal)
        if (!r.run || !keepOpen(chat?.messages ?? [], usedIt(name), tokensOf(r.output, r.addTools))) continue
        opened.push(r.output)
        if (r.addTools) use('skills', markUse(r.addTools, r.run))
      }
      if (opened.length) add('skills-open', `Already open from your last replies (follow them; do not open them again):\n\n${opened.join('\n\n')}`)
    }
  }
  // a plugin the chat used stays open the same way: sent already open (after the history) with its tools, saving a round
  const keptPlugins = usedBefore(chat?.messages ?? [], 'market', PLUGIN_OPENED)
    .map((n) => plugins.find((c) => c.card === n))
    .filter((c) => !!c)
  const openPlugins: string[] = []
  for (const c of keptPlugins) {
    const got = await c.load!()
    if (!keepOpen(chat?.messages ?? [], usedIt(c.card!, 'market', PLUGIN_OPENED), tokensOf(got.guide, got.tools))) continue
    openPlugins.push(got.guide)
    use('plugins-open', markUse(got.tools, { kind: 'market', title: PLUGIN_OPENED, output: c.card! }))
  }
  if (openPlugins.length) add('plugins-open', `Plugins already open from your last replies (use them; do not open them again):\n\n${openPlugins.join('\n\n')}`)
  const title = chat?.title || 'ChatGPT chat'
  if (project && can('project', true)) {
    add('project', project.text)
    // who it is for, whether money moves, what it keeps: said in the chat, it rules work out
    use('scope', [scopeTool(project.project.id)])
  }
  // the project's to-dos: one line until a reply needs them (adding steps, re-dating, ticking off)
  if (project && can('project', true)) {
    // the line stays the same between calls (it sits in the cached part): what is on the list comes when it is opened
    lazy.push({
      name: 'todo_list',
      brief: `this project's to-do list: to add, date, assign or tick off to-dos (a plan's steps, tasks agreed), or what is left`,
      guide: todoGuide(project.project.id),
      tools: todoTools(project.project.id, req.chatId)
    })
  }
  // the project's tech stack: one line until a reply needs it (finding and adding a tool, even one Plotter lacks)
  if (stack.length)
    lazy.push({
      name: 'tech_stack',
      brief: "this project's tech stack (what its Claude Code builds with): when work needs a tool, to add one, or to find and pick one Plotter lacks",
      guide: STACK_GUIDE,
      tools: stack,
      now: () => stackNow(req.chatId)
    })
  // Claude Code is in this chat too (it builds; Plotter talks it through): one line, with this turn only
  if (req.coder) add('coder', `Claude Code is in this chat too (the user switches who answers; its replies are marked [Claude Code]; never put such a label in your own reply). It builds in the project folder ${req.coder.folder}: it writes and runs the code, and its replies say what it did. You think things through with the user and never say you changed files. When they want something built, help them settle what, then say they can switch to Claude Code or press Build this under your reply.`)
  // in a project with Claude Code not in the chat yet: the real build is its job, so a "build it" never becomes a
  // whole game written in the reply (one such reply opened every guideline skill and ran to 382k tokens)
  else if (stack.length && !chat?.team && !role) add('build-real', BUILD_REAL_NOTE)
  // Plotter's way: a fixed guide, and where the project stands (after the conversation), in its own chats only
  const way = project && f.way && !chat?.team && !role && !study && !checking && !lab && !chat?.parentId ? projectWayParts(project.project.id) : null
  if (way) {
    add('way', way.guide)
    add('way-now', way.now)
    use('way', way.tools)
  }
  // the user's libraries (effects, kit pieces, speed patterns, parts, skills, roles, tools…): one constant line until a
  // reply needs what they hold, or has something worth keeping; then one tool finds across them and one keeps in any
  lazy.push({
    name: 'libraries',
    brief: "the user's libraries of kept pieces (effects, guideline lines, speed budgets and patterns, kit pieces, parts, skills, roles, tools): find what they have before planning or making, or keep something reusable",
    guide: `Find with library_find before planning or making something they may have (a moment's effect, a module, a pattern): say which effect each moment should have and which way fits it, in the user's own art. Keep with library_keep what is worth reusing: talk it through first; everything waits in their inbox for their yes (what adds to an item they have names it by its id), unless their own words here asked to keep it (agreed). Never keep a second item for one they have.`,
    tools: [
      findTool(),
      keepTool(CHAT_KINDS, req.chatId)
    ],
    now: () => [librariesLine() || 'Nothing is kept yet.', listEffects().length ? `The effects kept (id: name (kinds of moment)):
${effectIndex()}` : ''].filter(Boolean).join('\n')
  })
  // the Build path beside the chat: brainstorm → flow → prototype (each one constant line until a reply needs it, so
  // the instructions stay cached); none of it when Prototypes is switched off
  if (req.chatId && f.prototypes)
    lazy.push({
      name: 'flow',
      brief: "the project's flow beside the chat (screens and what leads between them; from the brainstorm, the base of a prototype): to map, read or change it, and before a prototype with no flow",
      guide: flowGuide(req.chatId),
      tools: flowTools(req.chatId)
    })
  if (req.chatId && f.prototypes)
    lazy.push({
      name: 'prototype',
      brief: 'a clickable prototype beside the chat (from the brainstorm and flow; game screens played for real): when asked for a prototype, clickable mockup or playable sample (describing the idea is not asking), or to update, read or change it; samples go beside the chat, never in a reply',
      guide: `${prototypeGuide(req.chatId)}

${sampleGuide(req.chatId)}`,
      tools: [...prototypeTools(req.chatId), ...sampleTools(req.chatId)]
    })
  // the Workflow mapper is in this chat too (the user switches who answers): its diagram, read when a reply needs it
  const diagram = req.diagram && !req.guest ? getWorkflow(req.diagram.workflowId) : null
  if (diagram) {
    lazy.push({
      name: 'workflow_diagram',
      brief: `the workflow diagram beside the chat, drawn by Workflow mapper (who also answers here, marked [Workflow mapper]; never write that label): its steps, links and numbers, when the talk turns to them`,
      guide: `${compactWorkflow(diagram, req.diagram!.copyId)}
You can read it; only Workflow mapper changes it. When the user wants it changed, help them settle what, and say they can switch to Workflow mapper (the switch above the message box) to have it drawn.`,
      tools: []
    })
  }
  const kit = can('kit', true) ? kitFor(project?.project.kitId, project?.project.id) : null
  // the brand (colours, type, logo) comes with the kit when it is opened, so it costs nothing until then
  const brand = kit ? brandFor(project?.project.brandId, project?.project.kitId) : null
  if (kit)
    lazy.push({
      name: 'design_kit',
      label: 'Opening your design kit…',
      brief: `the user's design kit "${kit.name}"${brand ? ` with the brand "${brand.name}"` : ''} (tokens, ${kit.components.length} components): before building anything visual in code (ui blocks, HTML, CSS, app screens), not pictures; its guide lists the components, kit_component gets their code`,
      guide: KIT_INSTRUCTIONS(kitBrief(kit, brand)),
      tools: kitTools(kit, brand?.id, req.chatId, title, afterReply)
    })
  // the performance kit: one line until a reply builds or changes app code, then its patterns (its budgets and rules are the performance skill)
  const perf = can('kit', true) ? getPerfKit() : null
  if (perf && perf.patterns.length)
    lazy.push({
      name: 'performance_kit',
      brief: `the user's performance kit (${perf.patterns.length} code patterns; keeps speed lessons): when writing or changing app code that loads, lists, animates, fetches, stores or calls a model (budgets and rules: the performance skill)`,
      guide: `${perfBrief(perf)}\nWhen you write app code, meet the performance skill's budgets and follow its rules; reuse a pattern where it fits (get its code with kit_perf_pattern). When you find and fix something slow, keep it with library_keep (a line of the performance skill, a perf-budget or a perf-pattern), so every app gets it.`,
      tools: perfToolSpecs().map((t) => ({ name: t.name, description: t.description, parameters: t.parameters, label: () => t.label, run: async (args: Record<string, unknown>) => {
        const out = t.run(args, 'ChatGPT')
        return { output: out.output, ...(out.card ? { run: { kind: 'kit' as const, title: out.card.title, output: out.card.output } } : {}) }
      } }))
    })
  // the parts library: one fixed line until a reply writes app code, then what it holds (one line each) and part_get
  const libParts = can('kit', true) ? listParts().parts : []
  if (libParts.length)
    lazy.push({
      name: 'parts_library',
      brief: "the user's parts library (running starters per type of app, proven modules): when writing code a part may already do, or starting a new app",
      guide: `What it holds (id, kind, stack: use when):\n${libParts.map((p) => `- ${p.id} (${p.kind}, ${p.stack}): ${p.useWhen}`).join('\n')}\nBuild on these rather than writing the same from scratch: read one with part_get and use its code. A new app starts from its type's starter (Claude Code copies it into the folder with starter_copy).`,
      tools: partToolSpecs()
        .filter((t) => !t.needsFolder)
        .map((t) => ({ name: t.name, description: t.description, parameters: t.parameters, label: () => t.label, run: async (args: Record<string, unknown>) => {
          try {
            return { output: t.run(args, {}) }
          } catch (e) {
            return { output: JSON.stringify({ error: e instanceof Error ? e.message : String(e) }) }
          }
        } }))
    })
  // the kit pieces a reply used, from its kit-uses block, recorded once the reply is finished
  if (kit)
    afterReply.push((text) => {
      const uses = kitUsesIn(text)
      if (!uses.length) return
      return runKitTool(kit.id, 'kit_record_use', { uses }, { by: 'ChatGPT', chatId: req.chatId, chatTitle: title }).card
    })
  // pictures: on for the Image mode, or while this chat's pictures make keeping them cheaper than opening them again
  // (keepOpen); otherwise one line a reply opens when asked for one (its guide and tools were about 2k characters on
  // every round of every chat, and none of 73 saved replies had made a picture)
  const imageModel = IMAGES && imageKeyStatus().on
  if (req.modes?.image || (can('pictures', true) && !study)) {
    const guide = IMAGE_INSTRUCTIONS(imageModel)
    const list = imageTools(imageModel, () => chatPictures(req))
    if (req.modes?.image || keepOpen(chat?.messages ?? [], (m) => !!m.toolRuns?.some((r) => r.kind === 'image'), tokensOf(guide, list))) {
      add('pictures', guide)
      use('pictures', list)
    } else lazy.push({ name: 'pictures', label: 'Opening pictures…', brief: imageModel ? PICTURES_BRIEF : PICTURES_BRIEF_SVG, guide, tools: list })
  }
  if (lazy.length && !study && !checking) {
    add('capabilities', CAPABILITIES_PROMPT(lazy))
    use('capabilities', [openCapability(lazy)])
  }
  if (req.beside) {
    add('side', SIDE_INSTRUCTIONS(req.beside))
    if (req.toSide)
      add(
        'side',
        `The user switched on "send to the ${sideName(req.beside)}" for their latest message: it is meant for that chat, not for you. Call side_chat_context, then send_to_side_chat once with a message that carries out what the user wrote: their words plus only the context from this chat that the other chat needs and does not have. Then reply to the user in one short line saying what you sent. Do not answer the message yourself.`
      )
    use('side', sideTools(req.beside, title))
  }
  const picked = modeInstructions(req, imageModel)
  add('picked', picked)
  // (not for a guest called in for its own job: the Workflow mapper draws diagrams, not documents)
  if ((f.canvas || req.canvas) && !req.guest && !study && !checking) add('canvas', CANVAS_INSTRUCTIONS)
  if (!lab && !study && !checking && f.lab && labCapture()) add('lab', LAB_NOTE)
  // a plain chat may offer to call in the Workflow mapper (one stable line, cached with the rest)
  // (not once the chat has a workflow: the mapper is already in it)
  if (!lab && !study && !role && !chat?.team && !req.page && f.mapper && !chat?.workflows?.length) add('guests', GUEST_OFFER)
  // what the chat settles is noted for the Decided panel (a stable line, cached); the list so far goes near the end
  if (!lab && !req.page && !study && !checking) {
    add('decide', DECIDE_NOTE)
    add('decided-now', decidedFor(chat, can('memory', f.memory)))
  } else if (req.page && can('memory', f.memory)) add('decided-now', decidedFor(null, true))
  // Brainstorm on: the user's messages go on the board beside the chat (the way is fixed and cached; the board changes, so last)
  if (!lab && !req.page && chat?.board?.on) {
    add('brainstorm', BRAINSTORM_NOTE)
    add('board-now', boardNote(chat.board))
  }
  if (req.canvas) add('canvas-now', canvasContext(req))
  // the chat beside a page: where the user is, and that page's tools (only for such a chat, only that page's)
  if (req.page) {
    const pg = pageSetup(req.page, req.model)
    add('page', pg.instructions)
    if (pg.tools.length) use('page', pg.tools)
  }
  if (req.research) add('research', RESEARCH_INSTRUCTIONS)
  // a workflow being followed: where the chat is in it and what comes next (it changes: after the history)
  // a check: the Overseer judging the step, told what it is judging rather than where the work is
  const follow = req.follow && !lab ? followSetup(req.follow.workflowId, req.follow.runId, role?.id ?? 'plotter', !!req.follow.check, req.follow.proof, !!req.follow.progress) : null
  if (follow) {
    add('follow', follow.guide)
    add(req.follow?.check ? 'follow-check' : 'follow-now', follow.note)
    use('follow', follow.tools)
  }
  // the Build chat's plan, and only the tools what it becomes needs
  if (building) {
    add('build', buildBrief(building))
    use('build', buildTools(building.plan?.becomes ?? building.becomes ?? 'skill', chat!.id))
  }
  // shared, unchanging parts first (they are cached across messages and chats); this chat's and this turn's last
  const ORDER = ['base', 'web', 'workflow', 'python', 'pictures', 'canvas', 'lab', 'guests', 'follow', 'decide', 'brainstorm', 'capabilities', 'skills-always', 'skills', 'research', 'role', 'project', 'side', 'team', 'build', 'decided-now', 'board-now', 'picked', 'canvas-now', 'page']
  parts.sort((a, b) => ORDER.indexOf(a.name) - ORDER.indexOf(b.name))
  return { parts, tools, webSearch, afterReply, ...(role ? { role } : {}), team, ...(chat ? { chat } : {}), ...(follow?.pictures.length ? { pictures: follow.pictures } : {}), ...(study ? { study } : {}) }
}

/**
 * The Workflow mapper's set-up: Plotter's base, its own fixed job (cached across chats), web search (on demand), the market's
 * tools on demand, what was decided, and its workflow tools. What changed in the diagram is not here:
 * it goes with the user's message (see ChatMessage.context), so everything before it stays cached.
 */
async function guestSetup(req: SendRequest, chat: Chat | undefined, web: WebMode): Promise<Awaited<ReturnType<typeof buildSetup>>> {
  const parts: SetupPart[] = [{ name: 'base', text: FULL_INSTRUCTIONS }]
  const tools: (LocalTool & { pack: string })[] = []
  if (web === 'on') {
    parts.push({ name: 'web', text: WEB_INSTRUCTIONS })
    tools.push({ ...pagePicturesTool(), pack: 'web' })
  }
  parts.push({ name: 'workflow-role', text: WORKFLOW_ROLE })
  parts.push({ name: 'decide', text: DECIDE_NOTE })
  const lazy: Capability[] = [web === 'open' ? webCapability() : null, marketCapability(undefined, pluginPieces().tools), ...pluginCapabilities()].filter((c) => !!c)
  if (lazy.length) {
    parts.push({ name: 'capabilities', text: CAPABILITIES_PROMPT(lazy) })
    tools.push({ ...openCapability(lazy), pack: 'capabilities' })
  }
  // Python for exact sums over many runs (a stable part, cached); what the user told Plotter before, with the parts that change
  parts.push({ name: 'python', text: PYTHON_INSTRUCTIONS })
  tools.push({ ...pythonTool(() => chatFiles(req)), pack: 'python' })
  const project = chat ? projectContext(chat) : null
  if (project) parts.push({ name: 'project', text: project.text })
  tools.push(...workflowTools(req.guest!.workflowId, req.guest!.copyId).map((t) => ({ ...t, pack: 'workflow' })))
  const trees = treesFor(req, chat)
  if (trees) parts.push({ name: 'trees', text: trees })
  // what the session settled so far (it changes: last)
  const decided = decidedFor(chat, readFeatures().memory)
  if (decided) parts.push({ name: 'decided-now', text: decided })
  if (req.coder) parts.push({ name: 'coder', text: `Claude Code is in this chat too and builds in ${req.coder.folder}; its replies are marked [Claude Code]. You change only the diagram, never files.` })
  return { parts, tools, webSearch: web === 'on', afterReply: [], team: '', ...(chat ? { chat } : {}) }
}

/**
 * The user's trees, on the mapper's first reply on a new, empty workflow only (nothing once it has replied there or
 * drawn anything), so asking for a map someone already has offers that tree first.
 */
function treesFor(req: SendRequest, chat: Chat | undefined): string {
  const g = req.guest
  if (!g || !chat?.guest || chat.guest.workflowId !== g.workflowId) return ''
  const since = chat.guest.joinedAt
  if (chat.messages.some((m) => m.role === 'assistant' && m.speaker === 'workflow' && m.at >= since && m.text)) return ''
  return treesNote(g.workflowId)
}

/**
 * Set-up parts that change between messages: sent after the history (as a note for this reply), not in the
 * instructions, so the fixed instructions and the history stay one cached prefix. Each is still measured by name.
 */
const CHANGING_PARTS = new Set(['way-now', 'trees', 'follow-now', 'follow-check', 'skills-open', 'plugins-open', 'project', 'side', 'team', 'build', 'decided-now', 'board-now', 'picked', 'canvas-now', 'page', 'research', 'coder'])

/** Set-up notes used by writing a block in the reply rather than calling a tool: the part and its block. */
const TEXT_USES: [part: string, block: RegExp][] = [
  ['canvas', /```canvas/],
  ['decide', /```decided/],
  ['lab', /```lab-idea/],
  ['guests', /```guest-offer/]
]
const textUses = (text: string): string[] => TEXT_USES.filter(([, re]) => re.test(text)).map(([part]) => `${part}.block`)

/** Characters by set-up part, and history: the conversation's text (what the usage record keeps). */
function partSizes(parts: SetupPart[], history: SendRequest['history']): Record<string, number> {
  const out: Record<string, number> = {}
  for (const p of parts) out[p.name] = (out[p.name] ?? 0) + p.text.length
  out['history'] = history.reduce((n, h) => n + h.text.length, 0)
  return out
}

export async function reply(req: SendRequest, handlers: ConversationHandlers, signal: AbortSignal, lab?: LabReply): Promise<ReplyUsage | undefined> {
  const { parts, tools, webSearch, afterReply, role, team, chat, pictures, study } = await buildSetup(req, lab)
  // what the reply is for, in the usage record: a check and a study are their own, whoever answers
  const tag = lab ? lab.tag : req.follow?.check ? 'check' : study ? 'study' : req.guest ? `guest:${req.guest.id}` : team ? `member:${role!.name}` : role ? `role:${role.name}` : 'chat'
  const fixed = parts.filter((x) => !CHANGING_PARTS.has(x.name))
  const changing = parts.filter((x) => CHANGING_PARTS.has(x.name))
  let text = ''
  // what this reply costs, from the calls it makes (kept with the role, for the trade-off of combining roles)
  const firstCall = nextUsageSeq()
  // a reply that fails or is stopped is marked in the usage record, so its rounds count as work lost
  const lost = (e: unknown): never => {
    if (!lab) usageRecord.add({ at: Date.now(), who: 'chatgpt', tag, reply: req.requestId, chat: req.chatId, calls: 0, input: 0, cached: 0, output: 0, outcome: signal.aborted ? 'stopped' : 'failed' })
    throw e
  }
  await runConversation(
    {
      model: req.model,
      effort: req.research ? 'high' : req.effort,
      instructions: fixed.map((x) => x.text).join('\n\n'),
      // in a team chat, the other members' messages are theirs, not this member's own
      history: team ? teamHistory(req.history, role!.id, req, chat?.team?.mode === 'tag') : req.history,
      ...(changing.length ? { context: `For this reply (what is current now; it follows the conversation):\n\n${changing.map((x) => x.text).join('\n\n')}` } : {}),
      // a check's recorded pictures: the Overseer sees what was made, not what was said about it
      ...(pictures?.length ? { contextPictures: pictures } : {}),
      // calls that share a prefix go to the same cache: a team member's turns, and each chat's own replies (its history
      // is the long part; without a key, rounds of one reply were often served from a cold cache)
      cacheKey: team ? `team:${chat!.id}:${role!.id}` : req.guest ? `mapper:${req.chatId}` : `chat:${req.chatId}`,
      webSearch,
      tools: lab ? tools.map(dryRun) : tools,
      verbosity: req.research ? 'high' : 'medium',
      tag,
      // for the usage record: what this reply sent by part (and the conversation), so each part's cost and use can be read
      measure: { reply: req.requestId, chat: req.chatId, parts: partSizes(parts, req.history) }
    },
    { ...handlers, onDelta: (t) => ((text += t), handlers.onDelta(t)) },
    signal
  ).catch(lost)
  const used = usageLog.filter((u) => u.seq >= firstCall)
  const usage: ReplyUsage = { calls: used.length, input: used.reduce((n, u) => n + u.input, 0), cached: used.reduce((n, u) => n + u.cached, 0), output: used.reduce((n, u) => n + u.output, 0) }
  if (lab) return usage
  // notes whose use shows in the reply's text (a block it ends with), not in a tool call: kept as a line of no calls
  const marks = textUses(text)
  if (marks.length) usageRecord.add({ at: Date.now(), who: 'chatgpt', tag, reply: req.requestId, chat: req.chatId, calls: 0, input: 0, cached: 0, output: 0, used: marks })
  const idea = labCapture() && readFeatures().lab ? labIdeaIn(text) : null
  if (idea) noteIdea(idea, { by: role?.name ?? 'ChatGPT', ...(chat ? { chatId: chat.id, chatTitle: chat.title } : {}) })
  for (const job of afterReply) {
    try {
      const card = job(text)
      if (card) handlers.onToolRun({ id: `t${Date.now().toString(36)}k`, kind: 'kit', title: card.title, output: card.output })
    } catch {
      // a save after the reply must not turn a finished reply into an error
    }
  }
  if (role) {
    const wishes = roleWishesIn(text)
    if (wishes.length) addWishes(role.id, wishes, 'work')
    bumpRole(role.id, { input: usage.input, output: usage.output })
  }
  return usage
}
