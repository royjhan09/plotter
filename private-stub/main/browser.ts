import type { BrowserWindow } from 'electron'
import type { BrowserDownload, DownloadSite } from '../../shared/api'

/** Public stand-in for the browser pane (in Plotter's private folder): switched off. */
export const BROWSER = false
const OFF = 'The browser pane is not part of this build.'

export function setupBrowser(_win: BrowserWindow, _open: (url: string) => void, _markShortcut?: () => void): void {}
export function setupDownloads(_send: (list: BrowserDownload[]) => void): void {}
export const browserDownloads = (): BrowserDownload[] => []
export function answerDownload(_id: string, _ok: boolean, _always?: boolean): void {}
export const downloadSites = (): DownloadSite[] => []
export const removeDownloadSite = (_host: string): DownloadSite[] => []
export function dismissDownload(_id: string): void {}
export function showDownload(_id: string): void {}
export async function capturePage(_webContentsId: number): Promise<string> {
  throw new Error(OFF)
}
export async function captureUrl(_url: string, _width: number, _height: number): Promise<string> {
  throw new Error(OFF)
}
export function saveMarkup(_dataUrl: string): string {
  throw new Error(OFF)
}
