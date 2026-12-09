import { BrowserWindow, Notification } from 'electron'
import { needsYou } from './appEvents'
import { getChat, writeChatFile } from './store'

/**
 * A chat starts or stops waiting for the user (needs: in a line; null: it no longer waits). The chat keeps it (a dot
 * in the list), and when it starts waiting while Plotter is not in front, a notification says so; clicking it opens
 * the chat. Used by workflow runs and by Fix it.
 */
export function tellNeedsYou(chatId: string, needs: string | null, body: string): void {
  const chat = getChat(chatId)
  if (!chat || (needs ?? undefined) === chat.needsYou) return
  writeChatFile(needs ? { ...chat, needsYou: needs } : (({ needsYou: _drop, ...rest }) => rest)(chat))
  needsYou({ chatId, needs })
  if (!needs || !Notification.isSupported()) return
  const win = BrowserWindow.getAllWindows()[0]
  if (win?.isFocused()) return
  const note = new Notification({ title: needs, body: body.slice(0, 180) })
  note.on('click', () => {
    if (win) {
      if (win.isMinimized()) win.restore()
      win.show()
      win.focus()
    }
    needsYou({ chatId, needs, open: true })
  })
  note.show()
}
