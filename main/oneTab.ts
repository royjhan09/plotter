/** Pages a method reads in a reply: one new tab for the reply, never one per page and never over the user's tab. */
import type { LocalTool } from './openai'

/**
 * Wraps browser_open for one reply. The first page opens in a new tab, so the tab the user has open stays as it was
 * (told to in the learning skill, the model still opened a page in the user's tab: a video they had open was
 * replaced). The pages after it load in that tab while it is still the one in front, so a study of a site leaves one
 * tab rather than one per page (it left four); if the user brought another tab to the front, the next page opens a new
 * tab again. front: the id of the tab in front now (the window reports it).
 */
export function oneNewTab(front: () => string | null): (t: LocalTool) => LocalTool {
  let mine: string | null = null
  return (t) =>
    t.name !== 'browser_open'
      ? t
      : {
          ...t,
          run: async (args, signal, progress) => {
            const before = front()
            const reuse = mine !== null && before === mine
            const out = await t.run({ ...args, new_tab: !reuse }, signal, progress)
            const now = front()
            if (!reuse && now !== before) mine = now
            return out
          }
        }
}
