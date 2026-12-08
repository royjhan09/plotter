/** Public stand-in for picking a guideline's version (in Plotter's private folder): nothing to keep in this build. */
const OFF = { output: '{"error":"Skills are not part of this build."}' }
export const SKILL_PICK = { name: 'skill_pick', description: '', parameters: { type: 'object', properties: {} } }
export const runSkillPick = (_args: Record<string, unknown>, _chatId?: string): { output: string; card?: { title: string; output: string } } => OFF
