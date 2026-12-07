import { createContext } from 'react'

/** The chat a reply is shown in: its project picks the design kit that fills in kit tags in previews; its id lets a reply's
 * card fill its message box; its folder is where a code block's Run button opens the terminal; send posts a message from a reply's card (an Ask card's answers). */
export const KitScope = createContext<{ projectId?: string | null; chatTitle?: string; chatId?: string | null; terminalFolder?: () => Promise<string | null>; send?: (text: string) => void }>({})
