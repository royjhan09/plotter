import { lazy } from 'react'

/** Public stand-in: the private pages are off (their stand-ins draw nothing). */
export { MARKET } from './Market'
export { COMPANY } from './Company'
export { LAB } from './Lab'
export { PIXEL } from './Pixel'
export { KITS } from './Kits'
export { WAY } from './WayPage'
export { RELEASE } from './ReleaseTab'
export const BROWSER_PANE = false
export const Market = lazy(() => import('./Market').then((m) => ({ default: m.Market })))
export const Company = lazy(() => import('./Company').then((m) => ({ default: m.Company })))
export const Lab = lazy(() => import('./Lab').then((m) => ({ default: m.Lab })))
export const Pixel = lazy(() => import('./Pixel').then((m) => ({ default: m.Pixel })))
export const Kits = lazy(() => import('./Kits').then((m) => ({ default: m.Kits })))
export const Way = lazy(() => import('./WayPage').then((m) => ({ default: m.WayPage })))
export const Release = lazy(() => import('./ReleaseTab').then((m) => ({ default: m.ReleaseTab })))
