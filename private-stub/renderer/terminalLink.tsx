/** Public stand-in for what the chats need from the terminal panel (in Plotter's private folder): switched off. */
export const TERMINAL = false

export interface TerminalAsk {
  folder?: Promise<string | null> | string | null
  command?: string
  leavePage?: boolean
}

export const TERMINAL_ASK = 'plotter-terminal-ask'
export const TERMINAL_LEAVE_PAGE = 'plotter-terminal-leave-page'
export function askTerminal(_ask: TerminalAsk = {}): void {}

export function TerminalIcon(_p: { size?: number }): React.JSX.Element | null {
  return null
}
