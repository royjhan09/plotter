import type { WorkflowSummary } from '../../shared/workflow'
import type { ChatSummary, Project, TeamSetup } from '../../shared/api'

/** Public stand-in for the company page (in Plotter's private folder): switched off. */
export const COMPANY = false

export function Company(_p: { startTab?: 'company' | 'companies'; projects: Project[]; chats: ChatSummary[]; onClose: () => void; onOpenProject: (id: string) => void; onStartChat: (roleId: string) => void; onStartTeam: (team: TeamSetup) => void; onOpenChat: (chatId: string) => void; startRole?: string; onTryInChat?: (text: string) => void; onOpenMarket?: (open: { popularId?: string; query?: string; page?: 'plugins' | 'skills' | 'abilities'; skill?: { id: string; kitId: string } }) => void; onNewProject?: () => void; onOpenWorkflow?: (w: WorkflowSummary) => void; onStartTodo?: (roleId: string, text: string, projectId?: string) => void }): React.JSX.Element | null {
  return null
}
