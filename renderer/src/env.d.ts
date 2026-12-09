import type { PlotterApi } from '../../shared/api'
import type { AtRest } from './atRest'

declare global {
  interface Window {
    plotter: PlotterApi
    /** The at-rest check, for the dev readout debug:atRest (main.tsx). */
    plotterAtRest: (still: number) => Promise<AtRest>
  }
}

