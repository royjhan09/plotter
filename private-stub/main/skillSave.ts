/** Public stand-in for saving know-how as skills (in Plotter's private folder): nothing to save in this build. */
const OFF = { output: '{"error":"Skills are not part of this build."}' }
export const SKILL_SAVE = { name: 'skill_save', description: '', parameters: { type: 'object', properties: {} } }
export const SKILL_PICK = { name: 'skill_pick', description: '', parameters: { type: 'object', properties: {} } }
export const runSkillSave = (_args: Record<string, unknown>, _chatId?: string): { output: string; card?: { title: string; output: string } } => OFF
export const runSkillPick = (_args: Record<string, unknown>, _chatId?: string): { output: string; card?: { title: string; output: string } } => OFF
