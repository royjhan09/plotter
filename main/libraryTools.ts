import { copyAssets } from './assets'
import { recordAssets, type RecordItem } from './assetRecords'
import { assetsRecorded } from './appEvents'

/**
 * The asset library's copy tool for an AI builder (Claude Code): the pictures, sounds, music and voice it found with
 * library_find, copied into the project it builds, each with its licence (given only when the library holds files);
 * and asset_record, for files brought in from elsewhere, so every one has its licence and CREDITS.md stays current.
 */

export interface LibraryToolSpec {
  name: string
  description: string
  parameters: Record<string, unknown>
  run: (args: Record<string, unknown>, folder: string | undefined) => string
}

/** Records files brought into the project from elsewhere: given to every run with a folder. */
export const ASSET_RECORD: LibraryToolSpec = {
  name: 'asset_record',
  description:
    'Record pictures, sounds or music brought into this project from elsewhere (a download, a free set) before using them: each file (path in the project) with its licence as its page or licence file names it, the page it came from, author and title when the licence asks for credit, and the need it fills (its what in .plotter/asset-needs). Plotter writes CREDITS.md.',
  parameters: {
    type: 'object',
    properties: {
      items: {
        type: 'array',
        items: {
          type: 'object',
          properties: { path: { type: 'string' }, license: { type: 'string' }, source: { type: 'string' }, author: { type: 'string' }, title: { type: 'string' }, need: { type: 'string' } },
          required: ['path', 'license', 'source']
        }
      }
    },
    required: ['items']
  },
  run: (args, folder) => {
    if (!folder) return JSON.stringify({ error: 'This chat has no project folder.' })
    const items = Array.isArray(args['items']) ? (args['items'] as RecordItem[]) : []
    if (!items.length) return JSON.stringify({ error: 'No items.' })
    const out = recordAssets(folder, items)
    assetsRecorded(folder)
    return JSON.stringify(out)
  }
}

export function libraryToolSpecs(): LibraryToolSpec[] {
  return [
    {
      name: 'library_copy',
      description:
        "Copy assets from the user's library into this project (by their ids from library_find), named after each and never over a file already there. Each comes back with its path and licence: keep credits where the project keeps them.",
      parameters: {
        type: 'object',
        properties: {
          ids: { type: 'array', items: { type: 'string' } },
          to: { type: 'string', description: 'The folder inside the project to copy into (default assets).' }
        },
        required: ['ids']
      },
      run: (args, folder) => {
        if (!folder) return JSON.stringify({ error: 'This chat has no project folder to copy into.' })
        const ids = Array.isArray(args['ids']) ? (args['ids'] as unknown[]).map(String) : []
        return JSON.stringify({ copied: copyAssets(ids, folder, typeof args['to'] === 'string' ? args['to'] : undefined) })
      }
    }
  ]
}

/** Runs one library tool; errors come back as its answer. */
export function runLibraryTool(name: string, args: Record<string, unknown>, folder: string | undefined): { output: string; isError: boolean } {
  const spec = [...libraryToolSpecs(), ASSET_RECORD].find((t) => t.name === name)
  if (!spec) return { output: JSON.stringify({ error: `No library tool ${name}.` }), isError: true }
  try {
    return { output: spec.run(args ?? {}, folder), isError: false }
  } catch (e) {
    return { output: JSON.stringify({ error: e instanceof Error ? e.message : String(e) }), isError: true }
  }
}
