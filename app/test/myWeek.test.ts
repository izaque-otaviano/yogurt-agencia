import { expect, it } from 'vitest'
import { defaultWeekFilters, taskOwnerKey, unassignedOwner, weekRange, weekTasks } from '../src/shared/myWeek'
import type { ProjectTaskInFolder } from '../src/shared/projectTasks'
import { isAppRoute } from '../src/shared/routes'

function task(id: string, due: string, fields: Partial<ProjectTaskInFolder> = {}): ProjectTaskInFolder {
  return { id, title: id, due, owner: 'Izaque', status: 'open', folderId: 'morifarma', folderName: 'Morifarma', meetingId: null, atMs: null, ...fields }
}

it('classifies open, due today, waiting and completed tasks without putting one task in two date groups', () => {
  const day = new Date(2026, 10, 27, 23, 58)
  const list = [
    task('overdue', '2026-11-26', { status: 'waiting' }), task('today', '2026-11-27'),
    task('Sunday', '2026-11-29'), task('Monday', '2026-11-30'),
    task('client photos', '', { status: 'waiting' }), task('finished', '2026-11-25', { status: 'done' }),
  ]
  const { counts, groups } = weekTasks(list, defaultWeekFilters, day)
  expect(counts).toEqual({ active: 5, overdue: 1, today: 1, week: 2, waiting: 2, done: 1 })
  expect(groups.overdue).toEqual([list[0]])
  expect(groups.today).toEqual([list[1]])
  expect(groups.week).toEqual([list[2]])
  expect(groups.later).toEqual([list[3]])
  expect(groups.undated).toEqual([list[4]])
  expect(groups.done).toEqual([])
  expect(weekTasks(list, { ...defaultWeekFilters, view: 'waiting' }, day).groups.overdue).toEqual([list[0]])
  expect(weekTasks(list, { ...defaultWeekFilters, view: 'done' }, day).groups.done).toEqual([list[5]])
  expect(weekTasks(list, { ...defaultWeekFilters, view: 'week' }, day).groups.later).toEqual([])
})

it('applies project and owner filters to both counts and visible tasks', () => {
  const day = new Date(2026, 10, 27, 12)
  const list = [
    task('banner', '2026-11-27', { owner: '  Izaque  Otaviano  ' }),
    task('app', '2026-11-27', { owner: 'Izaque Otaviano', folderId: 'app', folderName: 'App' }),
    task('photos', '2026-11-27', { owner: '   ' }),
  ]
  const result = weekTasks(list, { folder: 'morifarma', owner: taskOwnerKey('IZAQUE OTAVIANO'), view: 'today' }, day)
  expect(result.counts.today).toBe(1)
  expect(result.groups.today).toEqual([list[0]])
  expect(weekTasks(list, { ...defaultWeekFilters, owner: unassignedOwner }, day).groups.today).toEqual([list[2]])
})

it('uses a local day and stops the current week on Sunday across month and year boundaries', () => {
  expect(weekRange(new Date(2026, 11, 31, 23, 59))).toEqual({ today: '2026-12-31', sunday: '2027-01-03' })
  expect(weekRange(new Date(2026, 10, 29, 7))).toEqual({ today: '2026-11-29', sunday: '2026-11-29' })
  expect(isAppRoute('/my-week')).toBe(true)
})
