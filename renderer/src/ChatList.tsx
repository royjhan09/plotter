import { useContext, useEffect, useRef, useState } from 'react'
import { RoleBot } from '@private/renderer/RoleBot'
import { RolesContext } from './roles'
import type { ChatMetaPatch, ChatSummary, CompanySummary, Project, RoleEntity } from '../../shared/api'
import { tint } from './tint'
import { HueIcon, LOOK } from './hue'
import { ClaudeBuddy } from './ClaudeBuddy'
import icon from '../../assets/sprout.svg'
import { MapperAvatar } from './mapper'

/** Small line icons for the chat rows and their ⋯ menu. */
function Icon({ name }: { name: 'pin' | 'unpin' | 'more' | 'rename' | 'pdf' | 'archive' | 'unarchive' | 'trash' | 'chevron' | 'split' }): React.JSX.Element {
  const p = { viewBox: '0 0 24 24', width: 16, height: 16, fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const }
  switch (name) {
    case 'pin':
      return (
        <svg {...p}>
          <path d="M9 4h6l-1 6 3 3H7l3-3-1-6Z" />
          <path d="M12 13v7" />
        </svg>
      )
    case 'unpin':
      return (
        <svg {...p}>
          <path d="M9 4h6l-1 6 3 3H7l3-3-1-6Z" />
          <path d="M12 13v7M4 4l16 16" />
        </svg>
      )
    case 'more':
      return (
        <svg {...p} strokeWidth={2.6}>
          <path d="M5 12h.01M12 12h.01M19 12h.01" />
        </svg>
      )
    case 'rename':
      return (
        <svg {...p}>
          <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" />
        </svg>
      )
    case 'pdf':
      return (
        <svg {...p}>
          <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8Z" />
          <path d="M14 3v5h5M12 11v6M9.5 14.5 12 17l2.5-2.5" />
        </svg>
      )
    case 'archive':
      return (
        <svg {...p}>
          <rect x="3" y="4" width="18" height="5" rx="1.5" />
          <path d="M5 9v9a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V9M10 13h4" />
        </svg>
      )
    case 'unarchive':
      return (
        <svg {...p}>
          <rect x="3" y="4" width="18" height="5" rx="1.5" />
          <path d="M5 9v9a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V9M12 18v-6M9.5 14.5 12 12l2.5 2.5" />
        </svg>
      )
    case 'trash':
      return (
        <svg {...p}>
          <path d="M4 7h16M9 7V4.5h6V7M6 7l1 13h10l1-13M10 11v6M14 11v6" />
        </svg>
      )
    case 'split':
      return (
        <svg {...p}>
          <rect x="3" y="4" width="18" height="16" rx="2.5" />
          <path d="M12 4v16" />
        </svg>
      )
    case 'chevron':
      return (
        <svg {...p}>
          <path d="m9 6 6 6-6 6" />
        </svg>
      )
  }
}

interface Props {
  chats: ChatSummary[]
  /** The chats open on the left and right. */
  activeIds: string[]
  /** Of the chats on screen, the one being worked in (the other, beside it, is only outlined). */
  focusId?: string | null
  query: string
  /** False while the panel is closed: any open menu or rename is dropped. */
  visible: boolean
  onOpen: (id: string) => void
  onUpdate: (id: string, patch: ChatMetaPatch) => void
  onDelete: (chat: ChatSummary) => void
  /** Delete all chats (asks first). */
  onDeleteAll?: () => void
  onPdf?: (chat: ChatSummary) => void
  /** Open this chat on the other side (side by side). */
  onOpenBeside: (id: string) => void
  /** A row started being dragged (towards the chat area). */
  onDragStart: (id: string) => void
  /** The drag ended (dropped somewhere, or cancelled). */
  onDragEnd: () => void
  projects: Project[]
  /** The project page that is open, if any. */
  openProjectId: string | null
  onOpenProject: (id: string) => void
  /** Makes a new project (with this chat in it, when given) and opens it. */
  /** a new project: from a chat (named after it), or named by the user */
  onNewProject: (chatId?: string, name?: string) => void
  /** The chat being dragged from this list (so a drop on a project knows which). */
  dragged: () => string | null
}

/**
 * The chat list, as in ChatGPT: rows show only the title until hovered; then a pin button and a ⋯ menu
 * (Pin, Rename, Convert to PDF, Archive, Delete) appear. Pinned chats sit on top; archived ones fold away at the bottom.
 */
export function ChatList({ chats, activeIds, focusId, query, visible, onOpen, onUpdate, onDelete, onDeleteAll, onPdf, onOpenBeside, onDragStart, onDragEnd, projects: allProjects, openProjectId, onOpenProject, onNewProject, dragged }: Props): React.JSX.Element {
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set(JSON.parse(localStorage.getItem('plotter.openProjects') ?? '[]') as string[]))
  const [dropOn, setDropOn] = useState<string | null>(null)
  const roles = useContext(RolesContext)
  const roleOf = (id: string | undefined): RoleEntity | undefined => (id ? roles.find((r) => r.id === id) : undefined)
  /** A team chat's icon: its first members' bots, overlapping. */
  const TeamIcon = ({ ids }: { ids: string[] }): React.JSX.Element => (
    <span className="team-icon">
      {ids
        .map((id) => roleOf(id))
        .filter((r): r is RoleEntity => !!r)
        .slice(0, 3)
        .map((r) => (
          <RoleBot key={r.id} identity={r.identity} replies={r.replies} size={11} />
        ))}
    </span>
  )
  const toggleProject = (id: string): void =>
    setExpanded((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      localStorage.setItem('plotter.openProjects', JSON.stringify([...next]))
      return next
    })
  // the projects shown are the open company's: the company sits above them, switched from its menu
  const companies = useCompanies()
  const company = companies.find((c) => c.active)
  const companyOf = (id: string | undefined): string | undefined => (id && companies.some((c) => c.id === id) ? id : companies[0]?.id)
  const projects = company ? allProjects.filter((p) => companyOf(p.companyId) === company.id) : allProjects
  const known = new Set(allProjects.map((p) => p.id))
  const inAProject = (c: ChatSummary): boolean => !!c.projectId && known.has(c.projectId)
  const [menu, setMenu] = useState<{ id: string; left: number; top: number } | null>(null)
  const [renaming, setRenaming] = useState<string | null>(null)
  // a new project waiting for its name (the + asks for it first)
  const [naming, setNaming] = useState(false)
  const [showArchived, setShowArchived] = useState(false)
  const menuRef = useRef<HTMLDivElement>(null)
  const lastDrag = useRef(0)

  const q = query.trim().toLowerCase()
  const match = (c: ChatSummary): boolean => !q || c.title.toLowerCase().includes(q)
  // a chat in a project is listed under its project (while searching, everywhere it matches)
  const pinned = chats.filter((c) => c.pinned && !c.archived && match(c) && (q || !inAProject(c)))
  const recent = chats.filter((c) => !c.pinned && !c.archived && match(c) && (q || !inAProject(c)))
  const archived = chats.filter((c) => c.archived && match(c))
  const menuChat = menu ? chats.find((c) => c.id === menu.id) : undefined
  // a Workflow mapper session nests under the chat it was started from, wherever that chat is listed (not while searching)
  const listed = new Set(chats.filter((c) => !c.archived).map((c) => c.id))
  const nested = (c: ChatSummary): boolean => !q && !c.archived && !!c.parentId && listed.has(c.parentId)
  const rows = (list: ChatSummary[]): React.JSX.Element[] =>
    list.filter((c) => !nested(c)).flatMap((c) => [row(c), ...chats.filter((k) => nested(k) && k.parentId === c.id).map((k) => row(k, true))])

  useEffect(() => {
    if (!visible) {
      setMenu(null)
      setRenaming(null)
    }
  }, [visible])

  // The open menu: a click elsewhere or Esc closes it; P, R, A and Delete are its shortcuts.
  useEffect(() => {
    if (!menuChat) return
    const away = (e: MouseEvent): void => {
      if (!menuRef.current?.contains(e.target as Node)) setMenu(null)
    }
    const keys = (e: KeyboardEvent): void => {
      const k = e.key.toLowerCase()
      if (k === 'escape') return setMenu(null)
      const run: Record<string, () => void> = {
        p: () => !menuChat.archived && onUpdate(menuChat.id, { pinned: !menuChat.pinned }),
        r: () => setRenaming(menuChat.id),
        a: () => onUpdate(menuChat.id, { archived: !menuChat.archived }),
        delete: () => onDelete(menuChat)
      }
      if (run[k]) {
        e.preventDefault()
        setMenu(null)
        run[k]()
      }
    }
    document.addEventListener('mousedown', away)
    window.addEventListener('keydown', keys)
    return () => {
      document.removeEventListener('mousedown', away)
      window.removeEventListener('keydown', keys)
    }
  }, [menuChat, onUpdate, onDelete])

  const openMenu = (e: React.MouseEvent, id: string): void => {
    e.stopPropagation()
    if (menu?.id === id) return setMenu(null)
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect()
    const height = 300 + projects.length * 34
    const top = r.bottom + 4 + height > window.innerHeight ? Math.max(8, r.top - height - 4) : r.bottom + 4
    setMenu({ id, left: Math.min(r.left - 8, window.innerWidth - 220), top })
  }

  const row = (c: ChatSummary, child = false): React.JSX.Element => (
    <div
      key={c.id}
      className={`chat-item ${c.kind === 'claude' ? 'claude' : 'chatgpt'} ${activeIds.includes(c.id) ? (activeIds.length > 1 && focusId && c.id !== focusId ? 'beside' : 'active') : ''} ${menu?.id === c.id ? 'menu-open' : ''} ${renaming === c.id ? 'renaming' : ''} ${c.mapper ? 'mapper' : ''} ${child ? 'nested' : ''}`}
      onClick={() => renaming !== c.id && Date.now() - lastDrag.current > 400 && onOpen(c.id)}
      draggable={renaming !== c.id}
      onDragStart={(e) => {
        e.dataTransfer.setData('application/x-plotter-chat', c.id)
        e.dataTransfer.setData('text/plain', c.title) // some browsers pass only plain text along
        e.dataTransfer.effectAllowed = 'move'
        setMenu(null)
        onDragStart(c.id)
      }}
      onDragEnd={() => {
        lastDrag.current = Date.now() // a drag must never also count as a click on the row
        onDragEnd()
      }}
      title={c.kind === 'claude' ? 'Claude Code chat. Drag to the right side to open it beside another chat' : 'Drag to the right side to open it beside another chat'}
    >
      <span className="chat-kind">{c.mapper ? <MapperAvatar size={16} /> : c.kind === 'claude' && !roleOf(c.roleId) ? <ClaudeBuddy size={18} /> : c.teamMembers?.length ? <TeamIcon ids={c.teamMembers} /> : roleOf(c.roleId) ? <RoleBot identity={roleOf(c.roleId)!.identity} replies={roleOf(c.roleId)!.replies} size={14} /> : <img src={icon} alt="" />}</span>
      {renaming === c.id ? (
        <RenameInput
          initial={c.title}
          onDone={(title) => {
            setRenaming(null)
            if (title && title !== c.title) onUpdate(c.id, { title })
          }}
        />
      ) : (
        <span className="chat-title" title={c.title}>
          {c.title}
        </span>
      )}
      {c.needsYou && renaming !== c.id && <span className="chat-needs" title={c.needsYou} aria-label={c.needsYou} />}
      {renaming !== c.id && (
        <span className="row-tools">
          {c.archived ? (
            <button className="row-btn" title="Unarchive" onClick={(e) => (e.stopPropagation(), onUpdate(c.id, { archived: false }))}>
              <Icon name="unarchive" />
            </button>
          ) : (
            <button className={`row-btn ${c.pinned ? 'on' : ''}`} title={c.pinned ? 'Unpin' : 'Pin'} onClick={(e) => (e.stopPropagation(), onUpdate(c.id, { pinned: !c.pinned }))}>
              <Icon name={c.pinned ? 'unpin' : 'pin'} />
            </button>
          )}
          <button className="row-btn" title="More" aria-haspopup="menu" aria-expanded={menu?.id === c.id} onClick={(e) => openMenu(e, c.id)}>
            <Icon name="more" />
          </button>
        </span>
      )}
    </div>
  )

  const item = (icon: Parameters<typeof Icon>[0]['name'], label: string, key: string, run: () => void, danger = false): React.JSX.Element => (
    <button
      role="menuitem"
      className={`row-menu-item ${danger ? 'danger' : ''}`}
      onClick={(e) => {
        e.stopPropagation()
        setMenu(null)
        run()
      }}
    >
      <Icon name={icon} />
      <span>{label}</span>
      {key && <kbd>{key}</kbd>}
    </button>
  )

  return (
    <div className="chat-scroll" onScroll={() => setMenu(null)}>
      <div className="chat-list-label project-label">
        Projects
        <button className="row-btn" title="New project" onClick={() => setNaming(true)}>
          +
        </button>
      </div>
      <nav className="chat-list projects">
        {naming && (
          <div className="chat-item project-row renaming">
            <RenameInput
              initial=""
              placeholder="Project name"
              onDone={(name) => {
                setNaming(false)
                if (name) onNewProject(undefined, name)
              }}
            />
          </div>
        )}
        {projects.length === 0 && !naming && <p className="empty-list">Group chats into a project so they share what matters.</p>}
        {projects.map((p) => {
          const own = chats.filter((c) => c.projectId === p.id && !c.archived)
          const open = expanded.has(p.id)
          return (
            <div key={p.id}>
              <div
                className={`chat-item project-row ${openProjectId === p.id ? 'active' : ''} ${dropOn === p.id ? 'drop-on' : ''}`}
                onClick={() => onOpenProject(p.id)}
                onDragOver={(e) => {
                  if (!dragged()) return
                  e.preventDefault()
                  e.dataTransfer.dropEffect = 'move'
                  setDropOn(p.id)
                }}
                onDragLeave={() => setDropOn((d) => (d === p.id ? null : d))}
                onDrop={(e) => {
                  e.preventDefault()
                  setDropOn(null)
                  const id = dragged()
                  if (id) onUpdate(id, { projectId: p.id })
                }}
                title={`${p.name}: ${own.length} chat${own.length === 1 ? '' : 's'}, ${p.notes.length} shared note${p.notes.length === 1 ? '' : 's'}. Drop a chat here to move it in.`}
              >
                <button
                  className={`project-caret ${open ? 'open' : ''}`}
                  title={open ? 'Hide its chats' : 'Show its chats'}
                  onClick={(e) => {
                    e.stopPropagation()
                    toggleProject(p.id)
                  }}
                >
                  <Icon name="chevron" />
                </button>
                <span className="chat-kind">
                  <HueIcon look={LOOK.project} />
                </span>
                <span className="chat-title">{p.name}</span>
                <span className="project-count">{own.length}</span>
              </div>
              {open && <div className="project-chats-list">{own.length ? rows(own) : <p className="empty-list">No chats yet.</p>}</div>}
            </div>
          )
        })}
      </nav>
      {pinned.length > 0 && (
        <>
          <div className="chat-list-label">Pinned</div>
          <nav className="chat-list">{rows(pinned)}</nav>
        </>
      )}
      <div className="chat-list-label chat-list-head">
        <span>{q ? `Matching “${query.trim()}”` : 'Recent'}</span>
        {!q && onDeleteAll && chats.length > 0 && (
          <button className="chat-list-clear" title="Delete all chats (workflow diagrams, projects and code stay)" aria-label="Delete all chats" onClick={onDeleteAll}>
            <Icon name="trash" />
            <span>Delete all</span>
          </button>
        )}
      </div>
      <nav className="chat-list">
        {recent.length === 0 && <p className="empty-list">{q ? 'No chats match.' : pinned.length ? 'Everything else is pinned.' : 'No chats yet. Plant the first one.'}</p>}
        {rows(recent)}
      </nav>
      {archived.length > 0 && (
        <>
          <button className={`chat-list-label archived-toggle ${showArchived || q ? 'open' : ''}`} onClick={() => setShowArchived(!showArchived)}>
            <Icon name="chevron" />
            Archived · {archived.length}
          </button>
          {(showArchived || q) && <nav className="chat-list archived">{archived.map((c) => row(c))}</nav>}
        </>
      )}

      {menu && menuChat && (
        <div ref={menuRef} className="row-menu" role="menu" style={{ left: menu.left, top: menu.top }} onClick={(e) => e.stopPropagation()}>
          {!menuChat.archived && item(menuChat.pinned ? 'unpin' : 'pin', menuChat.pinned ? 'Unpin' : 'Pin', 'P', () => onUpdate(menuChat.id, { pinned: !menuChat.pinned }))}
          {item('rename', 'Rename', 'R', () => setRenaming(menuChat.id))}
          {item('split', 'Open side by side', '', () => onOpenBeside(menuChat.id))}
          {onPdf && item('pdf', 'Convert to PDF', '', () => onPdf(menuChat))}
          <div className="row-menu-sep" />
          <div className="row-menu-label">Project</div>
          {projects
            .filter((p) => p.id !== menuChat.projectId)
            .map((p) => (
              <button key={p.id} role="menuitem" className="row-menu-item" onClick={(e) => (e.stopPropagation(), setMenu(null), onUpdate(menuChat.id, { projectId: p.id }))}>
                <HueIcon look={LOOK.project} />
                <span>Move to {p.name}</span>
              </button>
            ))}
          {menuChat.projectId && known.has(menuChat.projectId) && item('unarchive', 'Take out of the project', '', () => onUpdate(menuChat.id, { projectId: null }))}
          <button role="menuitem" className="row-menu-item" onClick={(e) => (e.stopPropagation(), setMenu(null), onNewProject(menuChat.id))}>
            <HueIcon look={LOOK.project} />
            <span>New project with this chat</span>
          </button>
          <div className="row-menu-sep" />
          {item(menuChat.archived ? 'unarchive' : 'archive', menuChat.archived ? 'Unarchive' : 'Archive', 'A', () => onUpdate(menuChat.id, { archived: !menuChat.archived }))}
          <div className="row-menu-sep" />
          {item('trash', 'Delete', '', () => onDelete(menuChat), true)}
        </div>
      )}
    </div>
  )
}

/** Renames in place: Enter or clicking away saves, Esc cancels. */
function RenameInput({ initial, placeholder, onDone }: { initial: string; placeholder?: string; onDone: (title: string | null) => void }): React.JSX.Element {
  const [value, setValue] = useState(initial)
  const done = useRef(false)
  const finish = (title: string | null): void => {
    if (done.current) return
    done.current = true
    onDone(title)
  }
  return (
    <input
      className="rename-input"
      autoFocus
      value={value}
      {...(placeholder ? { placeholder, 'aria-label': placeholder } : {})}
      maxLength={200}
      onFocus={(e) => e.currentTarget.select()}
      onClick={(e) => e.stopPropagation()}
      onChange={(e) => setValue(e.target.value)}
      onKeyDown={(e) => {
        if (e.key === 'Enter') finish(value.trim() || null)
        if (e.key === 'Escape') {
          e.stopPropagation()
          finish(null)
        }
      }}
      onBlur={() => finish(value.trim() || null)}
    />
  )
}

/** The companies, one per idea (or a single stand-in), kept fresh. */
function useCompanies(): CompanySummary[] {
  const [companies, setCompanies] = useState<CompanySummary[]>([])
  useEffect(() => {
    const load = (): void => void window.plotter.company.list().then(setCompanies, () => setCompanies([]))
    load()
    return window.plotter.company.onChanged(load)
  }, [])
  return companies
}

/**
 * The open company, at the top of the chat panel (apart from the New chat buttons): its tile, name and a chevron
 * whose menu switches to another or opens them all. The projects in the list below are this company's.
 */
export function CompanySwitcher({ visible, onOpenCompanies }: { visible: boolean; onOpenCompanies?: () => void }): React.JSX.Element | null {
  const companies = useCompanies()
  const company = companies.find((c) => c.active)
  const [coMenu, setCoMenu] = useState<{ left: number; top: number } | null>(null)
  useEffect(() => {
    if (!visible) setCoMenu(null)
  }, [visible])
  if (!company) return null
  return (
    <>
      <div className="side-company">
        <button
          className="side-company-btn"
          aria-expanded={!!coMenu}
          title="Your companies: the projects below are this company's"
          onClick={(e) => {
            const r = e.currentTarget.getBoundingClientRect()
            setCoMenu(coMenu ? null : { left: r.left, top: r.bottom + 4 })
          }}
        >
          <span className="side-company-ic" style={tint(company.name)}>
            {company.name.trim().charAt(0).toUpperCase() || '?'}
          </span>
          <span className="side-company-name">{company.name}</span>
          <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="m6 9 6 6 6-6" />
          </svg>
        </button>
      </div>
    {coMenu && (
      <>
        <div className="co-menu-shade" onClick={() => setCoMenu(null)} />
        <div className="row-menu side-company-menu" role="menu" style={{ left: coMenu.left, top: coMenu.top }}>
          {companies.map((c) => (
            <button
              key={c.id}
              role="menuitem"
              className="row-menu-item"
              onClick={() => {
                setCoMenu(null)
                if (!c.active) void window.plotter.company.switchTo(c.id)
              }}
            >
              <span className="side-company-ic" style={tint(c.name)}>
                {c.name.trim().charAt(0).toUpperCase() || '?'}
              </span>
              {c.name}
              {c.active && <span className="side-company-check">✓</span>}
            </button>
          ))}
          {onOpenCompanies && (
            <>
              <div className="row-menu-sep" />
              <button role="menuitem" className="row-menu-item" onClick={() => (setCoMenu(null), onOpenCompanies())}>
                All companies
              </button>
            </>
          )}
        </div>
      </>
    )}
    </>
  )
}
