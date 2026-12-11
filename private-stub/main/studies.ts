import type { Study } from '../../shared/api'

/** Public stand-in for studies (in Plotter's private folder): none, and no tools. */
export const listStudies = (): Study[] => []
export const removeStudy = (_id: string): void => {}
export interface StudyToolSpec {
  name: string
  description: string
  parameters: Record<string, unknown>
  label: string
  final?: boolean
  run: (args: Record<string, unknown>) => string
}
export const studyToolSpecs = (): StudyToolSpec[] => []
export const runStudyTool = (_name: string, _args: Record<string, unknown>): string => '{}'
export const studyBrief = (_method?: string, _chatId?: string): string => ''
export const deeperChat = (_chatId?: string): boolean => false
export const linkStudy = (_id: string, _projectId: string): void => {}
