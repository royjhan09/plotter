import type { ClaudeCodeUpdate, TrackBuild, TrackState } from '../../shared/api'

/** Public stand-in for building in tracks (private add-on): nothing is built. */

const none = (): never => {
  throw new Error('Building in tracks is not in this build.')
}
export const trackPlan = (_studyId: string): { folder: string; features: number; most: number; built?: string } => none()
export const startTracks = async (_studyId: string, _emit: (u: ClaudeCodeUpdate) => void, _again?: boolean): Promise<{ chatId: string; projectId: string }> => none()
export const getTracks = (_buildId: string): TrackBuild | null => null
export const trackAgain = async (_buildId: string, _trackId: string, _emit: (u: ClaudeCodeUpdate) => void): Promise<TrackBuild> => none()
export const leaveTrack = async (_buildId: string, _trackId: string, _emit: (u: ClaudeCodeUpdate) => void): Promise<TrackBuild> => none()
export const findStandIns = async (_buildId: string, _emit: (u: ClaudeCodeUpdate) => void): Promise<{ chatId: string }> => none()
export const tracksOfFolder = (_folder: string): { name: string; state: TrackState; note?: string }[] => []
export const forgetProjectTracks = (_projectId: string): void => undefined
