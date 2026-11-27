export const MAX_TASK_SUGGESTIONS = 24
export type TaskSuggestion = {
  key: string; title: string; owner: string; due: string; deadline: string; atMs: number; excerpt: string
}
export type ReviewedTask = Pick<TaskSuggestion, 'key' | 'title' | 'owner' | 'due'>
export type TaskSuggestionView = {
  status: 'idle' | 'working' | 'ready' | 'failed'
  items: TaskSuggestion[]
}

export function isProjectDate(date: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return false
  const parsed = new Date(date)
  return Number.isFinite(+parsed) && parsed.toISOString().slice(0, 10) === date
}
