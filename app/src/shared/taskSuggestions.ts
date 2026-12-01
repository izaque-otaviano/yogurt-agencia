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

// Goma: the one-click card at the top of a summarized note ("4 tarefas encontradas")

/** The checked suggestions as the reviewed tasks the existing approval saves, in the order shown. */
export function quickTaskEdits(items: TaskSuggestion[], checked: ReadonlySet<string>): ReviewedTask[] {
  return items.filter(item => checked.has(item.key) && item.title.trim())
    .slice(0, MAX_TASK_SUGGESTIONS)
    .map(({ key, title, owner, due }) => ({ key, title: title.trim(), owner: owner.trim(), due: isProjectDate(due) ? due : '' }))
}

/** The meeting's own folder when it has exactly one; otherwise null, and the card asks which. */
export function quickTaskFolder(assigned: ReadonlyArray<{ id: string }>): string | null {
  return assigned.length === 1 ? assigned[0].id : null
}

/** Who and when, only as the meeting stated them (the spoken deadline before a date worked out from it). */
export function quickTaskMeta(item: Pick<TaskSuggestion, 'owner' | 'deadline' | 'due'>): { owner?: string; deadline?: string } {
  const owner = item.owner.trim(), deadline = item.deadline.trim() || (isProjectDate(item.due) ? item.due : '')
  return { ...(owner ? { owner } : {}), ...(deadline ? { deadline } : {}) }
}
