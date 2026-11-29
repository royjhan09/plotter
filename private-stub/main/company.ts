import type { CombineAdvice, CombineSuggestion, Company, RoleEntity, RoleLink, RoleMergeTradeoff } from '../../shared/api'

/** Public stand-in for the company page (in Plotter's private folder): none. */
export const COMPANY = false

const NONE: Company = { id: 'c1', name: 'My company', reportsTo: {}, updatedAt: 0 }
export const getCompany = (_id?: string): Company => NONE
export const activeCompanyId = (): string => 'c1'
export const firstCompanyId = (): string => 'c1'
export const companyIdOf = (_chat: unknown): string => 'c1'
export const listCompanies = (): { id: string; name: string; about?: string; active: boolean; onChart: number; updatedAt: number }[] => [{ id: 'c1', name: NONE.name, active: true, onChart: 0, updatedAt: 0 }]
export const createCompany = (_name: string, _about?: string): Company => NONE
export const setCompanyAbout = (_about: string): Company => NONE
export const switchCompany = (_id: string): Company => NONE
export const removeCompany = (_id: string): Company => NONE
export const renameCompany = (_name: string): Company => NONE
export const placeRole = (_roleId: string, _reportsTo: string | null): Company => NONE
export const labelLine = (_roleId: string, _label: string): Company => NONE
export const linkRoles = (_input: Omit<RoleLink, 'id'>): Company => NONE
export const unlinkRoles = (_id: string): Company => NONE
export const linkWords = (l: RoleLink): string => l.label ?? ''
export const roleTeam = (_role: RoleEntity, _companyId?: string): { manager?: string; reports: string[]; relations: string[] } | null => null
export const replaceInChart = (_a: string, _b: string, _merged: string): Company => NONE
export const mergeTradeoff = (_a: RoleEntity, _b: RoleEntity, _draft: Pick<RoleEntity, 'name' | 'tagline' | 'purpose' | 'responsibilities' | 'boundaries' | 'style' | 'tools'>): RoleMergeTradeoff => ({
  setupTokens: { a: 0, b: 0, merged: 0 },
  replyTokens: { a: 0, b: 0, measured: false },
  handoffTokens: 0,
  heavyPenalty: 0,
  perTask: { handoffs: 1, separate: 0, combined: 0 },
  breakEven: null,
  responsibilities: 0,
  tools: 0,
  warnings: [],
  advice: { combine: [], separate: [] }
})
export const noteHandoff = (_a: string, _b: string, _round: string): void => undefined
export const setPrefer = (_prefer: 'cost' | 'speed'): Company => NONE
export const dismissCombo = (_a: string, _b: string): void => undefined
export const combineAdvice = (_a: RoleEntity, _b: RoleEntity): CombineAdvice => ({ combine: [], separate: [] })
export const combineSuggestions = (_roles: RoleEntity[]): CombineSuggestion[] => []
