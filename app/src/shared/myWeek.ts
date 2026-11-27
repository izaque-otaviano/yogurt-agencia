import type { ProjectTaskInFolder } from './projectTasks'

export const weekViews = ['active', 'overdue', 'today', 'week', 'waiting', 'done'] as const
export type WeekView = typeof weekViews[number]
export type WeekFilters = { folder: string; owner: string; view: WeekView }
export const defaultWeekFilters: WeekFilters = { folder: '', owner: '', view: 'active' }

export const weekGroups = ['overdue', 'today', 'week', 'later', 'undated', 'done'] as const
type WeekGroup = typeof weekGroups[number]
export const unassignedOwner = 'unassigned'

export function taskOwnerKey(owner: string): string {
  const normalized = owner.trim().normalize('NFC').replace(/\s+/g, ' ').toLowerCase()
  return normalized ? `owner:${normalized}` : unassignedOwner
}

function dateKey(date: Date): string {
  const fixed = (value: number) => String(value).padStart(2, '0')
  return `${date.getFullYear()}-${fixed(date.getMonth() + 1)}-${fixed(date.getDate())}`
}

export function weekRange(day: Date): { today: string; sunday: string } {
  const sunday = new Date(day.getFullYear(), day.getMonth(), day.getDate() + (7 - day.getDay()) % 7)
  return { today: dateKey(day), sunday: dateKey(sunday) }
}

export function weekTasks(tasks: ProjectTaskInFolder[], filters: WeekFilters, day: Date) {
  const { today, sunday } = weekRange(day)
  const counts: Record<WeekView, number> = { active: 0, overdue: 0, today: 0, week: 0, waiting: 0, done: 0 }
  const groups: Record<WeekGroup, ProjectTaskInFolder[]> = { overdue: [], today: [], week: [], later: [], undated: [], done: [] }
  for (const task of tasks) {
    if ((filters.folder && task.folderId !== filters.folder) || (filters.owner && taskOwnerKey(task.owner) !== filters.owner)) continue
    const group = task.status === 'done' ? 'done' : !task.due ? 'undated' : task.due < today ? 'overdue'
      : task.due === today ? 'today' : task.due <= sunday ? 'week' : 'later'
    const waiting = task.status === 'waiting'
    const withinWeek = group === 'today' || group === 'week'
    if (group === 'done') counts.done++
    else {
      counts.active++
      if (group === 'overdue') counts.overdue++
      if (group === 'today') counts.today++
      if (withinWeek) counts.week++
      if (waiting) counts.waiting++
    }
    const visible = filters.view === 'active' ? group !== 'done'
      : filters.view === 'waiting' ? waiting : filters.view === 'week' ? withinWeek : group === filters.view
    if (visible) groups[group].push(task)
  }
  return { counts, groups }
}
