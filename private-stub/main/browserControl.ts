/** Public stand-in for chats using the browser pane (in Plotter's private folder): none. */
export interface BrowserTabState {
  webContentsId: number | null
  url: string
  title: string
}
export interface BrowserResult {
  text: string
  images?: string[]
}
export interface BrowserToolSpec {
  name: string
  description: string
  parameters: Record<string, unknown>
  label: (args: Record<string, unknown>) => string
  run: (args: Record<string, unknown>, who: string) => Promise<BrowserResult>
}

export const BROWSER_GUIDE = ''
export function setBrowserState(_s: { open: boolean; active: number | null; tabs: BrowserTabState[] }): void {}
export function setBrowserEmitter(_fn: (channel: string, payload: unknown) => void): void {}
export const browserToolSpecs = (): BrowserToolSpec[] => []
export async function debugBrowserTool(_name: string, _args: Record<string, unknown>, _url?: string): Promise<BrowserResult> {
  return { text: 'The browser pane is not part of this build.' }
}
export async function runBrowserTool(_name: string, _args: Record<string, unknown>, _who: string): Promise<BrowserResult> {
  return { text: 'The browser pane is not part of this build.' }
}
export const forChat = <T>(_chat: string | undefined, run: () => Promise<T>): Promise<T> => run()
export async function paneVideo(_who: string): Promise<BrowserResult | null> {
  return null
}
export function useDevPage(): void {}
export function setMirrorSize(_width: number, _height: number, _scale: number): void {}
export function mirrorInput(_input: unknown): Promise<string> | void {}
