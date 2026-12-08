import { copyAssets } from './assets'

/**
 * The asset library's copy tool for an AI builder (Claude Code): the pictures, sounds, music and voice it found with
 * library_find, copied into the project it builds, each with its licence. Given to a run only when the library holds
 * files.
 */

export interface LibraryToolSpec {
  name: string
  description: string
  parameters: Record<string, unknown>
  run: (args: Record<string, unknown>, folder: string | undefined) => string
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
  const spec = libraryToolSpecs().find((t) => t.name === name)
  if (!spec) return { output: JSON.stringify({ error: `No library tool ${name}.` }), isError: true }
  try {
    return { output: spec.run(args ?? {}, folder), isError: false }
  } catch (e) {
    return { output: JSON.stringify({ error: e instanceof Error ? e.message : String(e) }), isError: true }
  }
}
