/** Public stand-in for what the chats need from the browser pane (in Plotter's private folder): switched off. */
export const BROWSER = false

export interface BrowserAttach {
  attachments: import('../../shared/api').Attachment[]
  notes: string
  png: string
}

export function queueBrowserOpen(_url: string, _chat?: string | null): void {}

export function BrowserIcon(): React.JSX.Element | null {
  return null
}
