import { createContext, useContext, useEffect, useMemo, useState } from 'react'
import { SIGNED_OUT, type AuthState } from '../../shared/api'

const api = window.plotter

/** The ChatGPT sign-in this window runs on ended while it was open: the chats stay, and Sign in again is offered
 *  where it is needed (a reply that failed for it, the account menu). */
interface SignInAgain {
  ended: boolean
  busy: boolean
  signIn: () => void
  cancel: () => void
}

const Ctx = createContext<SignInAgain>({ ended: false, busy: false, signIn: () => undefined, cancel: () => undefined })

export const useSignInAgain = (): SignInAgain => useContext(Ctx)

export function SignInAgainProvider(p: { ended: boolean; onState: (s: AuthState) => void; children: React.ReactNode }): React.JSX.Element {
  const { ended, onState } = p
  const [busy, setBusy] = useState(false)
  // signed in meanwhile in the other Plotter: picked up when the window is next in front
  useEffect(() => {
    if (!ended) return
    const check = (): void => void api.auth.state().then((s) => s.signedIn && onState(s), () => undefined)
    window.addEventListener('focus', check)
    return () => window.removeEventListener('focus', check)
  }, [ended, onState])
  const value = useMemo<SignInAgain>(
    () => ({
      ended,
      busy,
      signIn: () => {
        setBusy(true)
        api.auth
          .signIn()
          .then(onState, () => undefined)
          .finally(() => setBusy(false))
      },
      cancel: () => void api.auth.cancelSignIn()
    }),
    [ended, busy, onState]
  )
  return <Ctx.Provider value={value}>{p.children}</Ctx.Provider>
}

/** A failed reply's error; one that failed because the sign-in ended offers to sign in again, while it still has. */
export function ReplyErrorLine({ error }: { error: string }): React.JSX.Element {
  const s = useSignInAgain()
  if (error !== SIGNED_OUT || !s.ended) return <div className="error">{error}</div>
  return (
    <div className="error signin-again">
      <span>{error}</span>
      {s.busy ? (
        <button className="btn small ghost" onClick={s.cancel} title="Finish signing in in your browser">
          Cancel sign-in
        </button>
      ) : (
        <button className="btn small primary" onClick={s.signIn}>
          Sign in again
        </button>
      )}
    </div>
  )
}
