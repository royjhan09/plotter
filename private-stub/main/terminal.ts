import type { TerminalSession } from '../../shared/api'

/** Public stand-in for the terminal panel's shells (in Plotter's private folder): switched off. */
export const TERMINAL = false
const OFF = 'The terminal is not part of this build.'

export function setTerminalEmitter(_fn: (channel: string, payload: unknown) => void): void {}
export async function openTerminal(_cwd: string | null, _cols: number, _rows: number): Promise<TerminalSession> {
  throw new Error(OFF)
}
export function listTerminals(): (TerminalSession & { screen: string })[] {
  return []
}
export function writeTerminal(_id: string, _data: string): void {}
export function resizeTerminal(_id: string, _cols: number, _rows: number): void {}
export function closeTerminal(_id: string): void {}
export function closeAllTerminals(): void {}
export const hasTerminals = (): boolean => false
export function readTerminal(_opts: { tab?: string; lines?: number } = {}): string {
  return OFF
}
