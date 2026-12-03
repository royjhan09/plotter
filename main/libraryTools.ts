import { copyAssets, libraryFiles } from './assets'
import { ASSET_KINDS, type AssetKind } from '../shared/assets'

/**
 * The asset library's tools for an AI builder (Claude Code): find the user's pictures, sounds, music and voice by what
 * they are, and copy the ones it uses into the project it builds, each with its licence. Given to a run only when the
 * library holds files.
 */

export interface LibraryToolSpec {
  name: string
  description: string
  parameters: Record<string, unknown>
  run: (args: Record<string, unknown>, folder: string | undefined) => string
}

const kindOf = (v: unknown): AssetKind | undefined => (ASSET_KINDS.some((k) => k.id === v) ? (v as AssetKind) : undefined)

export function libraryToolSpecs(): LibraryToolSpec[] {
  return [
    {
      name: 'library_find',
      description:
        "Search the user's asset library (pictures, sound effects, music and voice they bought, imported or kept from the AI) by what an asset is: name, area, tags, words. Use it before drawing or making an asset, or looking for one elsewhere. An empty query lists the newest.",
      parameters: {
        type: 'object',
        properties: {
          query: { type: 'string', description: 'What you need, in a few words (coin, forest background, jump sound).' },
          kind: { type: 'string', enum: ASSET_KINDS.filter((k) => k.id !== 'piece').map((k) => k.id) }
        },
        required: ['query']
      },
      run: (args) => {
        const query = String(args['query'] ?? '')
        const kind = kindOf(args['kind'])
        const hits = libraryFiles(query, kind)
        if (hits.length || !query.trim()) return JSON.stringify({ assets: hits })
        // nothing matched the words: the newest of that kind, for the builder to judge itself
        return JSON.stringify({ note: 'Nothing matched those words; these are the newest, to judge by what they are.', assets: libraryFiles('', kind) })
      }
    },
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
  const spec = libraryToolSpecs().find((t) => t.name === name)
  if (!spec) return { output: JSON.stringify({ error: `No library tool ${name}.` }), isError: true }
  try {
    return { output: spec.run(args ?? {}, folder), isError: false }
  } catch (e) {
    return { output: JSON.stringify({ error: e instanceof Error ? e.message : String(e) }), isError: true }
  }
}
