import { lazy, Suspense, useCallback, useContext, useEffect, useState } from 'react'
import { TodoList } from './Todos'
import { PROJECT_KINDS, ROLE_TOOL_INFO, type ProjectKind, type ChatKind, type ChatSummary, type KitSummary, type BrandSummary, type Project, type RecruitPick, type RoleDeployment, type RoleEntity, type RoleKit, type RoleTool } from '../../shared/api'
import { RoleBot } from '@private/renderer/RoleBot'
import { ROLES } from '@private/renderer/Roles'
import { RolesContext } from './roles'
import { ClaudeBuddy } from './ClaudeBuddy'
import { CLAUDE_CODE } from '@private/renderer/ClaudeCode'
import { TECH_STACK, TechStack } from '@private/renderer/GameTools'
import { ProjectKit } from '@private/renderer/ProjectKit'
import { RELEASE, Release } from '@private/renderer/pages'
import icon from '../../assets/sprout.svg'
import { WorkflowList } from './Workflow'
import { addTyped, DecidedAdd, DecidedGroups } from './Decided'
import type { Decision } from '../../shared/decisions'
import type { WorkflowSummary } from '../../shared/workflow'
import type { AnalysisWarning, BuildItem } from '../../shared/api'
import type { Prototype } from '../../shared/prototype'
import { ScreenThumb } from './protoShape'
import { CountChip } from './viz'
import { FlowIcon, PrototypeIcon } from './Build'
import { ResearchIcon } from './boardIcons'
import { HueTab, LOOK, Tile, type Look } from './hue'
import { useFeatures } from './features'
import { ScopePicker } from './ScopePicker'

const WayRow = lazy(() => import('@private/renderer/WayRow').then((m) => ({ default: m.WayRow })))
const ProjectSuggest = lazy(() => import('@private/renderer/ProjectSuggest'))

// the Analysis tab loads the first time it is opened
const Analysis = lazy(() => import('./Analysis').then((m) => ({ default: m.Analysis })))

const api = window.plotter

const when = (t: number): string => {
  const d = (Date.now() - t) / 1000
  if (d < 60) return 'just now'
  if (d < 3600) return `${Math.round(d / 60)} min ago`
  if (d < 86400) return `${Math.round(d / 3600)} h ago`
  return new Date(t).toLocaleDateString()
}

/**
 * A project's page: its chats (ChatGPT and Claude Code), new chats in it, and the shared memory every chat
 * in it sees. The memory is small on purpose; the chats add notes themselves, and you can edit them here.
 */
export function ProjectPage({
  project,
  chats,
  onClose,
  onOpenChat,
  onNewChat,
  onRemoveChat,
  onDeleted,
  onRoleChat,
  onOpenKit,
  onOpenWorkflow,
  onOpenBuild,
  onStartTodo,
  toast
}: {
  project: Project
  chats: ChatSummary[]
  onClose: () => void
  onOpenChat: (id: string) => void
  /** seed: a first message, waiting in the new chat's box */
  onNewChat: (kind: ChatKind, seed?: string) => void
  onRemoveChat: (id: string) => void
  onDeleted: () => void
  /** A chat with a role, in this project (with this project's tool picks and notes for it). */
  onRoleChat?: (roleId: string) => void
  /** Opens this project's copy of its kit on the Design kits page (what is changed there stays in the project). */
  onOpenKit?: (scopedId: string) => void
  /** Opens a workflow beside its chat. */
  onOpenWorkflow?: (w: WorkflowSummary) => void
  /** Opens a flow or a prototype in its chat, with the Build panel at it. */
  onOpenBuild?: (item: BuildItem) => void
  /** Start on a role's to-do: a chat with that role in this project, the task typed in. */
  onStartTodo?: (roleId: string, text: string) => void
  toast: (m: string) => void
}): React.JSX.Element {
  const [name, setName] = useState(project.name)
  const feats = useFeatures()
  const [confirmDelete, setConfirmDelete] = useState(false)
  // the project's own actions (delete) sit in a menu by its name, not on every tab
  const [menuOpen, setMenuOpen] = useState(false)
  useEffect(() => {
    if (!menuOpen && !confirmDelete) return
    const close = (): void => (setMenuOpen(false), setConfirmDelete(false))
    // Esc closes the menu only, not the page (stopped here, before the page's own Esc on window)
    const key = (e: KeyboardEvent): void => void (e.key === 'Escape' && (e.stopPropagation(), close()))
    document.addEventListener('pointerdown', close)
    document.addEventListener('keydown', key)
    return () => (document.removeEventListener('pointerdown', close), document.removeEventListener('keydown', key))
  }, [menuOpen, confirmDelete])
  // what the project is (chosen, or Plotter's guess from its files and name): its chats build with the rules that fit
  const [kinds, setKinds] = useState<{ kinds: ProjectKind[]; guessed: boolean } | null>(null)
  useEffect(() => void api.projects.kinds(project.id).then(setKinds, () => setKinds(null)), [project.id, project.updatedAt])
  const toggleKind = (k: ProjectKind): void => {
    const now = kinds?.kinds ?? []
    const next = now.includes(k) ? now.filter((x) => x !== k) : [...now, k]
    setKinds({ kinds: next, guessed: false })
    void api.projects.setKinds(project.id, next.length ? next : null).catch(fail)
  }
  // what its Analysis warns about, worked out when the page opens (a dot on the tab)
  const [warnings, setWarnings] = useState<AnalysisWarning[]>([])
  const loadWarnings = useCallback(() => void api.analysis.project.warnings(project.id).then(setWarnings, () => setWarnings([])), [project.id])
  useEffect(loadWarnings, [loadWarnings])
  const dismiss = (w: AnalysisWarning): void => {
    setWarnings((l) => l.filter((x) => x.id !== w.id))
    void api.analysis.dismiss(w.id, w.mark)
  }
  const [kits, setKits] = useState<KitSummary[]>([])
  useEffect(() => void api.kits.list().then(setKits, () => setKits([])), [])
  const [brands, setBrands] = useState<BrandSummary[]>([])
  useEffect(() => void api.brands.list().then(setBrands, () => setBrands([])), [])
  useEffect(() => setName(project.name), [project.name])
  useEffect(() => {
    const esc = (e: KeyboardEvent): void => {
      if (e.key === 'Escape' && !(e.target instanceof HTMLInputElement) && !(e.target instanceof HTMLTextAreaElement)) onClose()
    }
    window.addEventListener('keydown', esc)
    return () => window.removeEventListener('keydown', esc)
  }, [onClose])

  const inProject = chats.filter((c) => c.projectId === project.id && !c.archived)
  const fail = (e: unknown): void => toast((e instanceof Error ? e.message : String(e)).replace(/^Error invoking remote method '[^']+': (Error: )?/, ''))

  // the page is in tabs (one kind of thing at a time, not one long page); the last one picked stays
  type Tab = 'chats' | 'build' | 'todo' | 'workflows' | 'team' | 'decided' | 'stack' | 'design' | 'library' | 'release' | 'analysis'
  // what this project's work offered the shared libraries, waiting here before the inbox
  const [suggested, setSuggested] = useState(0)
  useEffect(() => {
    const lab = window.plotter.lab
    if (!lab) return
    const load = (): void => void lab.get().then((s) => setSuggested(s.ideas.filter((i) => i.status === 'suggested' && i.source?.projectId === project.id).length), () => setSuggested(0))
    load()
    return lab.onChanged(load)
  }, [project.id])
  const [tab, setTabState] = useState<Tab>(() => (localStorage.getItem('plotter.project.tab') as Tab | null) ?? 'chats')
  const setTab = (t: Tab): void => (localStorage.setItem('plotter.project.tab', t), setTabState(t))
  const TABS: [Tab, string, number | null, Look][] = [
    ['chats', 'Chats', inProject.length, LOOK.chat],
    ...(onOpenBuild ? ([['build', 'Build', null, LOOK.build]] as [Tab, string, null, Look][]) : []),
    ['todo', 'To-do', null, LOOK.todo],
    ...(onOpenWorkflow ? ([['workflows', 'Workflows', null, LOOK.workflow]] as [Tab, string, null, Look][]) : []),
    ...(ROLES ? ([['team', 'Team', project.roles?.length ?? 0, LOOK.team]] as [Tab, string, number, Look][]) : []),
    ['decided', 'Decided', project.decisions?.length ?? 0, LOOK.decided],
    ['stack', 'Tech stack', null, LOOK.stack],
    ...(kits.length || brands.length ? ([['design', 'Design', null, LOOK.design]] as [Tab, string, null, Look][]) : []),
    ...(window.plotter.lab ? ([['library', 'For the library', suggested, LOOK.inbox]] as [Tab, string, number, Look][]) : []),
    ...(RELEASE ? ([['release', 'Release', null, LOOK.release]] as [Tab, string, null, Look][]) : []),
    ['analysis', 'Analysis', null, LOOK.analysis]
  ]
  const shown: Tab = TABS.some(([t]) => t === tab) ? tab : 'chats'

  // the app's newest screenshot as the page's picture (else the project's tile)
  const [cover, setCover] = useState<string | null>(null)
  useEffect(() => void api.app.covers([project.id]).then((c) => setCover(c[project.id] ?? null), () => setCover(null)), [project.id])

  const setDecided = (next: Decision[]): void => void api.projects.setDecisions(project.id, next).catch(fail)

  return (
    <div className="market-page project-page">
      <div className="market-inner project-inner">
      <header className="market-head">
        <div className="project-title-row">
          {cover ? <img className="project-cover" src={cover} alt="" draggable={false} /> : <Tile look={LOOK.project} size="lg" />}
          <input
            className="project-name"
            value={name}
            maxLength={80}
            onChange={(e) => setName(e.target.value)}
            onBlur={() => name.trim() && name.trim() !== project.name && void api.projects.rename(project.id, name)}
            onKeyDown={(e) => e.key === 'Enter' && (e.currentTarget as HTMLInputElement).blur()}
            aria-label="Project name"
            title="Click to rename"
          />
          <span className="project-menu" onPointerDown={(e) => e.stopPropagation()}>
            <button className="icon-btn project-menu-btn" aria-label="Project actions" aria-expanded={menuOpen} onClick={() => (setMenuOpen(!menuOpen), setConfirmDelete(false))}>
              ⋯
            </button>
            {menuOpen && (
              <div className="pop right down" role="menu">
                <button role="menuitem" className="pop-item danger" onClick={() => (setMenuOpen(false), setConfirmDelete(true))}>
                  Delete project
                </button>
              </div>
            )}
            {confirmDelete && (
              <div className="pop right down project-delete-confirm" role="alertdialog">
                <span>Delete “{project.name}” and its shared memory? Its chats stay, outside any project.</span>
                <div className="project-delete-actions">
                  <button className="btn small" onClick={() => setConfirmDelete(false)}>
                    Cancel
                  </button>
                  <button className="btn small danger" onClick={() => void api.projects.remove(project.id).then(onDeleted).catch(fail)}>
                    Delete project
                  </button>
                </div>
              </div>
            )}
          </span>
        </div>
        {/* Plotter's way: where the project stands; a step's Do it opens a chat here with its ask waiting */}
        {feats.way && (
          <Suspense fallback={<div className="way-row" />}>
            <WayRow projectId={project.id} busy={false} onAsk={(s) => s.ask && onNewChat('chatgpt', s.ask)} onRelease={() => setTab('release')} />
          </Suspense>
        )}
      </header>

      <nav className="kit-tabs co-tabs project-tabs hue-tabs" role="tablist" aria-label="This project">
        {TABS.map(([key, label, n, look]) => (
          <HueTab key={key} hue={look.hue} on={shown === key} {...(n ? { n } : {})} onClick={() => setTab(key)}>
            {label}
            {key === 'analysis' && warnings.length > 0 && <span className="an-warn-dot" title={`${warnings.length} to look at`} />}
          </HueTab>
        ))}
      </nav>

      <div className="project-body">
        {shown === 'chats' && (
        <section className="project-section">
            <div className="project-section-head">
              <span />
              <div className="project-new">
                <button className="btn small" onClick={() => onNewChat('chatgpt')}>
                  <img src={icon} alt="" width={16} height={16} /> New chat
                </button>
                {CLAUDE_CODE && (
                  <button className="btn small" onClick={() => onNewChat('claude')}>
                    <ClaudeBuddy size={16} /> New Claude Code chat
                  </button>
                )}
              </div>
            </div>
            {inProject.length === 0 ? (
              <p className="project-empty" title="Start one here, or drag a chat from the chat list onto the project">No chats yet</p>
            ) : (
              <div className="project-chats">
                {inProject.map((c) => (
                  <div key={c.id} className="project-chat" onClick={() => onOpenChat(c.id)}>
                    <span className="chat-kind">{c.kind === 'claude' ? <ClaudeBuddy size={18} /> : <img src={icon} alt="" />}</span>
                    <span className="project-chat-title">{c.title}</span>
                    <span className="project-chat-when">{when(c.updatedAt)}</span>
                    <button
                      className="row-btn"
                      title="Take out of the project"
                      onClick={(e) => {
                        e.stopPropagation()
                        onRemoveChat(c.id)
                      }}
                    >
                      ×
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}

        {onOpenBuild && shown === 'build' && (
          <section className="project-section">
            <BuildList projectId={project.id} chats={chats} onOpen={onOpenBuild} {...(CLAUDE_CODE ? { onBuild: () => onNewChat('claude', `Build “${project.name}” for real, as a project I can run and publish, from what this project’s chats settled.`) } : {})} />
          </section>
        )}

        {shown === 'todo' && (
        <section className="project-section">
            <TodoList filter={{ projectId: project.id }} projectId={project.id} {...(onStartTodo ? { onStart: (roleId: string, text: string) => onStartTodo(roleId, text) } : {})} />
          </section>
        )}

        {onOpenWorkflow && shown === 'workflows' && (
          <section className="project-section">
            <WorkflowList filter={{ projectId: project.id }} projectId={project.id} onOpen={onOpenWorkflow} empty="No workflows yet" />
          </section>
        )}

        {ROLES && shown === 'team' && <ProjectRoles project={project} onChat={onRoleChat} />}

        {shown === 'decided' && (
          <section className="project-section project-decided">
            <DecidedAdd onAdd={(raw) => setDecided(addTyped(project.decisions ?? [], raw, 'project'))} />
            {project.decisions?.length ? <DecidedGroups list={project.decisions} onChange={setDecided} /> : <p className="project-empty">Nothing decided yet</p>}
          </section>
        )}

        {kits.length > 0 && shown === 'design' && (
          <section className="project-section">
            <div className="project-section-head">
              <h3>Design kit</h3>
              <select
                className="setting-select"
                value={project.kitId ?? ''}
                onChange={(e) => void api.projects.setKit(project.id, e.target.value || null).catch(fail)}
              >
                <option value="">Default ({kits.find((k) => k.isDefault)?.name ?? 'none'})</option>
                {kits.map((k) => (
                  <option key={k.id} value={k.id}>
                    {k.name}
                  </option>
                ))}
              </select>
            </div>
            {onOpenKit && <ProjectKit project={project} onOpenKit={onOpenKit} />}
          </section>
        )}

        {brands.length > 0 && shown === 'design' && (
          <section className="project-section">
            <div className="project-section-head">
              <h3>Brand</h3>
              <select className="setting-select" value={project.brandId ?? ''} onChange={(e) => void api.projects.setBrand(project.id, e.target.value || null).catch(fail)}>
                <option value="">Default ({brands.find((b) => b.isDefault)?.name ?? 'none'})</option>
                {brands.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
                <option value="none">None: the app picks its own look</option>
              </select>
            </div>
          </section>
        )}

        {shown === 'stack' && (
        <section className="project-section">
            <div className="project-section-head">
              <h3>
                What it is
                {kinds?.guessed && kinds.kinds.length > 0 && (
                  <span className="kind-guessed" title="Plotter’s guess from the project’s files and name: pick to set it yourself">
                    Guessed
                  </span>
                )}
              </h3>
              {kinds && !kinds.guessed && (
                <button className="link muted" title="Let Plotter guess from the project’s files and name again" onClick={() => void api.projects.setKinds(project.id, null).then(() => api.projects.kinds(project.id)).then(setKinds, fail)}>
                  Guess again
                </button>
              )}
            </div>
            <div className="kind-chips" role="group" aria-label="What this project is">
              {PROJECT_KINDS.map((k) => {
                const on = !!kinds?.kinds.includes(k.id)
                return (
                  <button key={k.id} className={`kind-chip ${on ? 'on' : ''}`} aria-pressed={on} title={`${k.hint}. Its chats build with the rules for this kind of project`} onClick={() => toggleKind(k.id)}>
                    {k.label}
                  </button>
                )
              })}
            </div>
          </section>
        )}

        {shown === 'stack' && (
          <section className="project-section">
            <div className="project-section-head">
              <h3>Who it’s for</h3>
            </div>
            <ScopePicker scope={project.scope} onChange={(next) => void api.projects.setScope(project.id, next).catch(fail)} />
          </section>
        )}

        {TECH_STACK && shown === 'stack' && (
          <section className="project-section">
            <TechStack
              projectId={project.id}
              harness={[
                ...(CLAUDE_CODE ? [{ key: 'claude', name: 'Claude Code', does: 'Builds in the project’s folder', icon: <ClaudeBuddy size={30} />, on: inProject.some((c) => c.kind === 'claude'), onAdd: () => onNewChat('claude') }] : []),
                { key: 'chatgpt', name: 'ChatGPT', does: 'Talks it through, plans, writes', icon: <img src={icon} alt="" width={30} height={30} />, on: inProject.some((c) => c.kind !== 'claude'), onAdd: () => onNewChat('chatgpt') }
              ]}
            />
          </section>
        )}

        {shown === 'library' && (
          <section className="project-section">
            <Suspense fallback={<div className="suggest-page" />}>
              <ProjectSuggest projectId={project.id} onOpenChat={onOpenChat} />
            </Suspense>
          </section>
        )}

        {shown === 'release' && (
          <section className="project-section">
            <Suspense fallback={<div className="relc-tab" />}>
              <Release projectId={project.id} onScope={() => setTab('stack')} />
            </Suspense>
          </section>
        )}

        {shown === 'analysis' && (
          <section className="project-section">
            <Suspense fallback={<div className="page-loading" />}>
              <Analysis project={project.id} onNewChat={(seed) => onNewChat('chatgpt', seed)} onOpenChat={onOpenChat} warnings={warnings} onDismiss={dismiss} onRefresh={loadWarnings} />
            </Suspense>
          </section>
        )}
      </div>
      </div>
    </div>
  )
}

/**
 * The roles working in a project: each a generic role (made once on the Roles page) with this project's own picks:
 * which of its usual tools it uses here, and notes on what is different here.
 */
function ProjectRoles({ project, onChat }: { project: Project; onChat?: (roleId: string) => void }): React.JSX.Element {
  const roles = useContext(RolesContext).filter((r) => !r.retired)
  const [open, setOpen] = useState<string | null>(null)
  const deployed = (project.roles ?? []).map((d) => ({ d, role: roles.find((r) => r.id === d.roleId) })).filter((x): x is { d: RoleDeployment; role: RoleEntity } => !!x.role)
  const free = roles.filter((r) => !deployed.some((x) => x.role.id === r.id))
  const save = (d: RoleDeployment): void => void api.projects.setRole(project.id, d)
  return (
    <section className="project-section">
      <Recruiter project={project} />
      <div className="project-section-head">
        <h3>Roles</h3>
        {free.length > 0 && (
          <select
            className="project-role-add"
            value=""
            onChange={(e) => {
              const r = roles.find((x) => x.id === e.target.value)
              if (!r) return
              save({ roleId: r.id, tools: r.tools })
              setOpen(r.id)
            }}
            aria-label="Add a role to this project"
          >
            <option value="">+ Add a role</option>
            {free.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name}
              </option>
            ))}
          </select>
        )}
      </div>
      {deployed.length === 0 ? (
        <p className="project-empty" title={roles.length ? 'A role added here keeps its job; this project picks its tools and adds its own notes' : 'Make roles on the Roles page first'}>
          No roles here yet
        </p>
      ) : (
        <div className="project-roles">
          {deployed.map(({ d, role }) => {
            // a role with its own skills and tools picks those below, not the all-or-nothing switches
            const own = !!(role.skillIds?.length || role.marketIds?.length)
            const options = ([...new Set([...(role.toolOptions ?? []), ...role.tools])] as RoleTool[]).filter((t) => !own || (t !== 'skills' && t !== 'market'))
            const changed = d.tools.join() !== role.tools.join() || !!d.notes
            return (
              <div key={role.id} className={`project-role ${open === role.id ? 'open' : ''}`}>
                <div className="project-role-head">
                  <span className="project-role-bot" style={{ ['--role' as string]: role.identity.color }}>
                    <RoleBot identity={role.identity} replies={role.replies} size={30} />
                  </span>
                  <span className="project-role-name">
                    <b>{role.name}</b>
                    <span>
                      {role.engine === 'claude' ? 'Claude Code' : d.tools.length ? d.tools.map((t) => ROLE_TOOL_INFO[t].label).join(', ') : 'No tools'}
                      {role.skillIds?.length ? ` · ${d.skillIds ? d.skillIds.filter((x) => role.skillIds!.includes(x)).length : role.skillIds.length} of ${role.skillIds.length} skills` : ''}
                      {changed || d.skillIds || d.marketIds ? ' · adjusted for this project' : ''}
                    </span>
                  </span>
                  {onChat && (
                    <button className="btn small primary" onClick={() => onChat(role.id)}>
                      Chat
                    </button>
                  )}
                  <button className="link" onClick={() => setOpen(open === role.id ? null : role.id)}>
                    {open === role.id ? 'Done' : 'Adjust'}
                  </button>
                </div>
                {open === role.id && (
                  <div className="project-role-body">
                    {role.engine !== 'claude' && (
                      <div className="kit-field">
                        <span>Tools here (from what this job usually uses)</span>
                        <div className="role-tool-pick">
                          {options.map((t) => (
                            <button key={t} className={d.tools.includes(t) ? 'on' : ''} title={ROLE_TOOL_INFO[t].hint} onClick={() => save({ ...d, tools: d.tools.includes(t) ? d.tools.filter((x) => x !== t) : [...d.tools, t] })}>
                              {ROLE_TOOL_INFO[t].label}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                    <ProjectRoleKit role={role} d={d} save={save} />
                    <label className="kit-field">
                      <span>In this project</span>
                      <textarea
                        rows={2}
                        defaultValue={d.notes ?? ''}
                        placeholder="What is different here: tone, audience, conventions…"
                        onBlur={(e) => e.target.value !== (d.notes ?? '') && save({ ...d, notes: e.target.value })}
                      />
                    </label>
                    <button className="link danger-text" onClick={() => void api.projects.removeRole(project.id, role.id)}>
                      Take out of this project
                    </button>
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}
    </section>
  )
}

/**
 * A role's own skills and tools, as this project uses them: all of them unless the project (or the Recruiter) picked
 * a part, so the role carries only what the work here needs. Hidden when the role has none.
 */
function ProjectRoleKit({ role, d, save }: { role: RoleEntity; d: RoleDeployment; save: (d: RoleDeployment) => void }): React.JSX.Element | null {
  const [kit, setKit] = useState<RoleKit | null>(null)
  useEffect(() => void api.roles.kit(role.id).then(setKit, () => setKit(null)), [role.id, role.updatedAt])
  if (!kit || (!kit.skills.length && !kit.tools.length)) return null
  const skillsOn = d.skillIds ?? kit.skills.map((s) => s.id)
  const toolsOn = d.marketIds ?? kit.tools.map((t) => t.id)
  // a plugin's tools go together: one switch per plugin (or per tool of its own)
  const apps = [...new Map(kit.tools.map((t) => [t.plugin ?? t.name, kit.tools.filter((x) => (x.plugin ?? x.name) === (t.plugin ?? t.name)).map((x) => x.id)])).entries()]
  const flip = (list: string[], ids: string[], on: boolean): string[] => (on ? list.filter((x) => !ids.includes(x)) : [...new Set([...list, ...ids])])
  return (
    <>
      {kit.skills.length > 0 && (
        <div className="kit-field">
          <span>Skills here (from its own)</span>
          <div className="role-tool-pick">
            {kit.skills.map((s) => {
              const on = skillsOn.includes(s.id)
              return (
                <button key={s.id} className={on ? 'on' : ''} title={s.description} onClick={() => save({ ...d, skillIds: flip(skillsOn, [s.id], on) })}>
                  {s.name}
                </button>
              )
            })}
          </div>
        </div>
      )}
      {apps.length > 0 && (
        <div className="kit-field">
          <span>Plugins and tools here (from its own)</span>
          <div className="role-tool-pick">
            {apps.map(([name, ids]) => {
              const on = ids.every((x) => toolsOn.includes(x))
              return (
                <button key={name} className={on ? 'on' : ''} onClick={() => save({ ...d, marketIds: flip(toolsOn, ids, on) })}>
                  {name}
                </button>
              )
            })}
          </div>
        </div>
      )}
    </>
  )
}

/** The Recruiter's suggested team for the project: each role reused or new, with this project's tools and skills. */
function Recruiter({ project }: { project: Project }): React.JSX.Element | null {
  const roles = useContext(RolesContext)
  const hr = roles.find((r) => r.builtin === 'recruiter')
  const [busy, setBusy] = useState<number | 'all' | 'ask' | null>(null)
  const [error, setError] = useState<string | null>(null)
  if (!hr) return null
  const rec = project.recruit
  const run = async (what: number | 'all' | 'ask', job: () => Promise<unknown>): Promise<void> => {
    setBusy(what)
    setError(null)
    try {
      await job()
    } catch (e) {
      setError(e instanceof Error ? e.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '') : String(e))
    } finally {
      setBusy(null)
    }
  }
  const working = (p: RecruitPick): boolean => !!p.roleId && !!project.roles?.some((r) => r.roleId === p.roleId)
  const open = (rec?.picks ?? []).map((p, i) => ({ p, i })).filter((x) => !x.p.added && !working(x.p))
  const ask = (): void => void run('ask', () => api.projects.recruit(project.id))
  return (
    <div className="recruit">
      <div className="recruit-head">
        <span className="recruit-bot" style={{ ['--role' as string]: hr.identity.color }}>
          <RoleBot identity={hr.identity} replies={hr.replies} size={30} working={!!rec?.pending || busy === 'ask'} />
        </span>
        <span className="recruit-title">
          <b>Recruiter</b>
          <span>
            {rec?.pending || busy === 'ask'
              ? 'Looking at what this project needs…'
              : rec?.error
                ? `Could not suggest a team: ${rec.error}`
                : rec?.summary || (rec ? 'Suggested team' : 'Suggests the roles this project needs, with their tools and skills.')}
          </span>
        </span>
        {!rec?.pending && (
          <button className="link" disabled={busy !== null} onClick={ask}>
            {rec ? 'Ask again' : 'Suggest a team'}
          </button>
        )}
      </div>
      {!rec?.pending && rec && rec.picks.length > 0 && (
        <div className="recruit-picks">
          {rec.picks.map((p, i) => {
            const mine = p.roleId ? roles.find((r) => r.id === p.roleId) : undefined
            const identity = mine?.identity ?? p.draft?.identity
            return (
              <div key={i} className={`recruit-pick ${p.added || working(p) ? 'added' : ''}`}>
                <span className="project-role-bot" style={{ ['--role' as string]: identity?.color ?? '#e8590c' }}>
                  {identity && <RoleBot identity={identity} replies={mine?.replies ?? 0} size={28} />}
                </span>
                <span className="recruit-pick-body">
                  <span className="recruit-pick-name">
                    <b>{p.name}</b>
                    <span className={`recruit-tag ${mine ? 'yours' : 'new'}`}>{mine ? 'your role' : 'new role'}</span>
                    {p.engine === 'claude' && <span className="recruit-tag">Claude Code</span>}
                  </span>
                  <span className="recruit-why">{p.why}</span>
                  <span className="role-tools">
                    {p.engine !== 'claude' && (p.tools.length ? p.tools.map((t) => <span key={t}>{ROLE_TOOL_INFO[t].label}</span>) : <span>No tools</span>)}
                    {p.skills.map((k) => (
                      <span key={k} className="recruit-skill">
                        {k}
                      </span>
                    ))}
                  </span>
                </span>
                {p.added || working(p) ? (
                  <span className="recruit-added">{p.added ? 'Added' : 'In this project'}</span>
                ) : (
                  <button className="btn small" disabled={busy !== null} onClick={() => void run(i, () => api.projects.hire(project.id, i))}>
                    {busy === i ? 'Adding…' : 'Add to project'}
                  </button>
                )}
              </div>
            )
          })}
          {open.length > 1 && (
            <button
              className="btn small primary recruit-all"
              disabled={busy !== null}
              onClick={() =>
                void run('all', async () => {
                  for (const { i } of open) await api.projects.hire(project.id, i)
                })
              }
            >
              {busy === 'all' ? 'Adding…' : `Add all ${open.length}`}
            </button>
          )}
        </div>
      )}
      {error && <p className="error">{error}</p>}
    </div>
  )
}

/** A made thing's picture: a prototype's first screen drawn small, a research's first stills, else its kind's tile. */
function BuildPic({ item }: { item: BuildItem }): React.JSX.Element {
  const [proto, setProto] = useState<Prototype | null>(null)
  const [stills, setStills] = useState<string[]>([])
  useEffect(() => {
    let live = true
    if (item.kind === 'prototype') void api.prototype.get(item.id).then((p) => live && setProto(p), () => undefined)
    if (item.kind === 'research')
      void api.research.refs().then(async (refs) => {
        const names = refs.filter((r) => r.researchId === item.id && r.ref.frames[0]).slice(0, 3).map((r) => r.ref.frames[0]!)
        const urls = (await Promise.all(names.map((n) => api.research.still(n).catch(() => null)))).filter((u): u is string => !!u)
        if (live) setStills(urls)
      }, () => undefined)
    return () => void (live = false)
  }, [item.id, item.kind])
  const first = proto?.screens[0]
  if (proto && first)
    return (
      <span className="build-card-pic">
        <ScreenThumb screen={first} proto={proto} />
      </span>
    )
  if (stills.length)
    return (
      <span className="build-card-pic stills">
        {stills.map((u) => (
          <img key={u.slice(-40)} src={u} alt="" draggable={false} />
        ))}
      </span>
    )
  return (
    <span className={`build-card-pic blank k-${item.kind}`}>
      {item.kind === 'research' ? <ResearchIcon size={28} /> : item.kind === 'flow' ? <FlowIcon size={28} /> : <PrototypeIcon size={28} />}
    </span>
  )
}

/**
 * What the project's chats have made to try: each research, flow and prototype as a card with its picture (a screen,
 * stills, else its kind), its name and its count, newest first; a click opens it in its chat, with the Build panel at it.
 */
function BuildList({ projectId, chats, onOpen, onBuild }: { projectId: string; chats: ChatSummary[]; onOpen: (item: BuildItem) => void; onBuild?: () => void }): React.JSX.Element {
  const [items, setItems] = useState<BuildItem[] | null>(null)
  useEffect(() => {
    const load = (): void => void api.build.list({ projectId }).then(setItems, () => setItems([]))
    load()
    const offFlow = api.flow.onChanged(load)
    const offProto = api.prototype.onChanged(load)
    const offResearch = api.research.onChanged(load)
    return () => (offFlow(), offProto(), offResearch())
  }, [projectId])
  return (
    <>
      <div className="project-section-head">
        <h3>
          Research and builds {!!items?.length && <span className="co-count">{items.length}</span>}
        </h3>
        {onBuild && (
          <div className="project-new">
            <button className="btn small primary" title="A new Claude Code chat in this project, its first message ready to send" onClick={onBuild}>
              <ClaudeBuddy size={16} /> Build it for real
            </button>
          </div>
        )}
      </div>
      {items && !items.length ? (
        <p className="project-empty">Nothing made yet</p>
      ) : (
        <div className="build-cards">
          {(items ?? []).map((i) => {
            const chat = chats.find((c) => c.id === i.chatId)
            return (
              <button key={i.id} className="build-card" onClick={() => i.chatId && onOpen(i)} title={chat ? `Opens in “${chat.title}”` : undefined}>
                <BuildPic item={i} />
                <span className="build-card-row">
                  <span className={`build-row-icon k-${i.kind}`} aria-hidden="true">
                    {i.kind === 'research' ? <ResearchIcon size={14} /> : i.kind === 'flow' ? <FlowIcon size={14} /> : <PrototypeIcon size={14} />}
                  </span>
                  <b>{i.title}</b>
                  <CountChip look={i.kind === 'research' ? LOOK.idea : LOOK.design} n={i.screens} name={i.kind === 'research' ? (i.screens === 1 ? 'reference' : 'references') : i.screens === 1 ? 'screen' : 'screens'} />
                </span>
              </button>
            )
          })}
        </div>
      )}
    </>
  )
}