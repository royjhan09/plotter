import { beforeEach, describe, expect, it, vi } from 'vitest'
import { SIGNED_OUT } from '../shared/api'

// Two Plotters (the desktop app and the test view) share the stored secrets; this one is under test, and the
// "other" one is played by writing to the store directly.
let stored: Record<string, unknown> | null = null
vi.mock('electron', () => ({ shell: { openExternal: vi.fn() } }))
vi.mock('./store', () => ({
  readSecrets: () => (stored ? { ...stored } : null),
  writeSecrets: (v: Record<string, unknown>) => void (stored = { ...v }),
  clearSecrets: () => void (stored = null),
  readSettings: () => ({}),
  updateSettings: () => ({})
}))

const session = (refreshToken: string, expiresIn: number, sub = 'u1'): Record<string, unknown> => ({
  clientId: 'c',
  accessToken: `at-${refreshToken}`,
  refreshToken,
  idToken: '',
  expiresAt: Date.now() + expiresIn,
  scope: 'openid',
  account: { email: 'a@b.c' },
  sub
})

const fetchMock = vi.fn()
vi.stubGlobal('fetch', fetchMock)
const grant = (refresh: string): Response => new Response(JSON.stringify({ access_token: `at-${refresh}`, refresh_token: refresh, expires_in: 3600 }), { status: 200 })
const spent = (): Response => new Response(JSON.stringify({ error: 'invalid_grant' }), { status: 400 })

async function fresh(): Promise<typeof import('./auth')> {
  vi.resetModules()
  return import('./auth')
}

beforeEach(() => {
  stored = null
  fetchMock.mockReset()
})

describe('one ChatGPT sign-in shared by two Plotters', () => {
  it('takes the session the other Plotter refreshed instead of spending its own rotated token', async () => {
    stored = session('r1', 10_000) // about to expire
    const auth = await fresh()
    auth.loadSession()
    stored = session('r2', 3_600_000) // the other Plotter refreshed meanwhile
    expect(await auth.accessToken()).toBe('at-r2')
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('retries once with the newer stored session when its own refresh token was already spent', async () => {
    stored = session('r1', 10_000)
    const auth = await fresh()
    auth.loadSession()
    fetchMock.mockImplementationOnce(async () => {
      stored = session('r2', 10_000) // the other Plotter's refresh landed while ours was on its way
      return spent()
    })
    fetchMock.mockResolvedValueOnce(grant('r3'))
    expect(await auth.accessToken()).toBe('at-r3')
    expect(stored?.['refreshToken']).toBe('r3')
  })

  it('tells the window when the sign-in ends, gives the one signed-out error, and keeps the client id', async () => {
    stored = session('r1', 10_000)
    const auth = await fresh()
    auth.loadSession()
    const changes = vi.fn()
    auth.onAuthChange(changes)
    fetchMock.mockResolvedValueOnce(spent())
    await expect(auth.accessToken()).rejects.toThrow(SIGNED_OUT)
    expect(changes).toHaveBeenCalledTimes(1)
    expect(auth.authState()).toEqual({ signedIn: false })
    expect(stored).toMatchObject({ clientId: 'c', refreshToken: '' })
    await expect(auth.accessToken()).rejects.toThrow(SIGNED_OUT)
  })

  it('picks up a sign-in made in the other Plotter after its own ended', async () => {
    const auth = await fresh()
    auth.loadSession()
    const changes = vi.fn()
    auth.onAuthChange(changes)
    expect(auth.authState()).toEqual({ signedIn: false })
    stored = session('r9', 3_600_000)
    expect(auth.authState()).toMatchObject({ signedIn: true, account: { email: 'a@b.c' } })
    expect(changes).toHaveBeenCalledTimes(1)
    expect(await auth.accessToken()).toBe('at-r9')
  })
})
