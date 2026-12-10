import type { ProjectKind } from './api'

/**
 * Who a project is for, in the few questions apps commonly ask (what it is for, who uses it, how people pay, whether
 * they sign in), each optional. Said, an answer switches off work it rules out (an app for yourself needs no privacy
 * page, no sales tax), so guidelines and release checks carry the scope they are for; an answer not given rules
 * nothing out. Whether it costs money to run is never asked: it is found in its code (see ScopeFacts).
 */
export interface ProjectScope {
  purpose?: 'fun' | 'personal' | 'business'
  /** Just me, friends and family, or anyone. */
  who?: 'me' | 'known' | 'public'
  pay?: 'free' | 'once' | 'subscription' | 'in-app' | 'undecided'
  signIn?: boolean
  /** What was said to be out of scope ("no phone version"), one line each. */
  out?: string[]
}

/** The scope as said, with what was found in the project (metered: its code calls a paid service). */
export type ScopeFacts = ProjectScope & { metered?: boolean }

/** What a guideline or a check can be for: each a value of one answer, or a fact found in the project. */
export type ScopeTag = 'personal' | 'known' | 'public' | 'business' | 'paid' | 'metered' | 'accounts'

const PAID: ProjectScope['pay'][] = ['once', 'subscription', 'in-app']

/** Whether a scope has each tag (undefined: that answer is not given, or the fact not found yet). */
const TAG_OF: Record<ScopeTag, (s: ScopeFacts) => boolean | undefined> = {
  personal: (s) => (s.who ? s.who === 'me' : undefined),
  known: (s) => (s.who ? s.who === 'known' : undefined),
  public: (s) => (s.who ? s.who === 'public' : undefined),
  business: (s) => (s.purpose ? s.purpose === 'business' : undefined),
  paid: (s) => (s.pay && s.pay !== 'undecided' ? PAID.includes(s.pay) : undefined),
  metered: (s) => s.metered,
  accounts: (s) => s.signIn
}

/**
 * Does something for these scope tags fit a project? It fits when it is for no scope in particular, when one of its
 * tags holds, or when an answer one of its tags depends on is not given yet (nothing is ruled out unsaid).
 */
/** Does one of these tags hold for a project, as said or found (what is offered only to projects that need it)? */
export const holdsScope = (tags: ScopeTag[], scope: ScopeFacts | undefined): boolean => tags.some((t) => TAG_OF[t](scope ?? {}) === true)

export function fitsScope(tags: ScopeTag[] | undefined, scope: ScopeFacts | undefined): boolean {
  if (!tags?.length) return true
  return tags.some((t) => TAG_OF[t](scope ?? {}) !== false)
}

type Option = { id: string; label: string }
/** The questions on screen and for the model, in the order they are asked. */
export const SCOPE_ASKS: Record<'purpose' | 'who' | 'pay' | 'signIn', { label: string; options: Option[] }> = {
  purpose: { label: 'What it’s for', options: [{ id: 'fun', label: 'Just for fun' }, { id: 'personal', label: 'Personal use' }, { id: 'business', label: 'Business' }] },
  who: { label: 'Who uses it', options: [{ id: 'me', label: 'Just me' }, { id: 'known', label: 'Friends & family' }, { id: 'public', label: 'Anyone' }] },
  pay: { label: 'How people pay', options: [{ id: 'free', label: 'Free' }, { id: 'once', label: 'One-time purchase' }, { id: 'subscription', label: 'Subscription' }, { id: 'in-app', label: 'In-app purchases' }, { id: 'undecided', label: 'Not decided' }] },
  signIn: { label: 'People sign in', options: [{ id: 'no', label: 'No' }, { id: 'yes', label: 'Yes' }] }
}
export type ScopeAsk = keyof typeof SCOPE_ASKS

/** An answer as its option id (signIn as yes or no), or undefined when not given. */
export const answerOf = (s: ProjectScope, k: ScopeAsk): string | undefined => (k === 'signIn' ? (s.signIn === undefined ? undefined : s.signIn ? 'yes' : 'no') : s[k])

/** Who it is for is said (the way's step is done once who uses it and how people pay are given). */
export const scopeSet = (s: ProjectScope | undefined): boolean => !!s?.who && !!s.pay

const ids = <T extends string>(k: ScopeAsk): T[] => SCOPE_ASKS[k].options.map((o) => o.id as T)

/**
 * Cleans a scope from the screen, a tool or the store: only known answers and a few short out-of-scope lines (null:
 * nothing left). A scope saved before these questions is read here: they pay becomes not decided, accounts a sign-in.
 */
export function cleanScope(raw: unknown): ProjectScope | null {
  const r = (raw ?? {}) as Record<string, unknown>
  const pick = <T extends string>(v: unknown, ok: T[]): T | undefined => (ok.includes(v as T) ? (v as T) : undefined)
  const out = Array.isArray(r['out']) ? [...new Set(r['out'].map((x) => String(x).trim().slice(0, 120)).filter(Boolean))].slice(0, 12) : []
  const oldPay = r['money'] === 'free' ? 'free' : r['money'] === 'they-pay' ? 'undecided' : undefined
  const oldSignIn = r['data'] === 'accounts' ? true : r['data'] === 'none' || r['data'] === 'device' ? false : undefined
  const purpose = pick<NonNullable<ProjectScope['purpose']>>(r['purpose'], ids('purpose'))
  const who = pick<NonNullable<ProjectScope['who']>>(r['who'], ids('who'))
  const pay = pick<NonNullable<ProjectScope['pay']>>(r['pay'] ?? oldPay, ids('pay'))
  const signIn = typeof r['signIn'] === 'boolean' ? r['signIn'] : oldSignIn
  const s: ProjectScope = { ...(purpose ? { purpose } : {}), ...(who ? { who } : {}), ...(pay ? { pay } : {}), ...(signIn !== undefined ? { signIn } : {}), ...(out.length ? { out } : {}) }
  return Object.keys(s).length ? s : null
}

/** A scope saved before these questions (its answers were money, metered, data and guessed). */
export const oldScope = (raw: unknown): boolean => !!raw && typeof raw === 'object' && ['money', 'metered', 'data', 'guessed'].some((k) => k in (raw as object))

const PLATFORM: Partial<Record<ProjectKind, string>> = { desktop: 'desktop', site: 'web', mobile: 'phone' }

/** The scope as one line for the model ("Scope: business · anyone · desktop · subscription · people sign in · out of scope: …"; empty: none said). */
export function scopeLine(s: ProjectScope | undefined, kinds: ProjectKind[] = []): string {
  if (!s) return ''
  const label = (k: ScopeAsk): string => {
    const id = answerOf(s, k)
    const l = id ? (SCOPE_ASKS[k].options.find((o) => o.id === id)?.label ?? '') : ''
    return l && l[0]!.toLowerCase() + l.slice(1)
  }
  const parts = [
    label('purpose'),
    label('who'),
    kinds.flatMap((k) => PLATFORM[k] ?? []).join(' and '),
    s.pay === 'undecided' ? 'how people pay not decided' : label('pay'),
    s.signIn === undefined ? '' : s.signIn ? 'people sign in' : 'no sign-in',
    s.out?.length ? `out of scope: ${s.out.join('; ')}` : ''
  ].filter(Boolean)
  return parts.length ? `Scope: ${parts.join(' · ')}` : ''
}
