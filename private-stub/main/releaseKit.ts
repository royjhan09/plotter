import type { ReleaseCheck, ReleaseStanding } from '../../shared/api'

/** Public stand-in for release checks (private add-on): there are none, so nothing holds a release. */
export const releaseChecks = (): ReleaseCheck[] => []
export const releaseOf = (_projectId: string): ReleaseStanding | null => null
export const forgetRelease = (_projectId: string): void => undefined
export const runRelease = async (_projectId: string, _slow: boolean): Promise<ReleaseStanding | null> => null
