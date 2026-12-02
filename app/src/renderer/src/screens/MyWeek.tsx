import { useEffect, useMemo, useRef, useState } from 'react'
import type { Folder, LibrarySource } from '../../../shared/types'
import { taskStatuses, type ProjectTaskInFolder, type TaskStatus } from '../../../shared/projectTasks'
import { taskOwnerKey, unassignedOwner, weekGroups, weekTasks, weekViews, type WeekFilters } from '../../../shared/myWeek'
import { language, t } from '../../../shared/i18n'
import { useDay } from '../dates'
import { useScrollMemory } from '../useScrollMemory'
import { weekLabels } from '../weekLabels'
import { projectLabels, taskTime } from '../projectLabels'
import { snapshotLabels } from '../snapshotLabels'
import { InlineError } from '../components/InlineError'
import { TaskMetadata } from '../components/ProjectTasks'
import { SnapshotDialog } from '../components/MeetingSnapshots'
import { sysLabels } from '../sysLabels'
import { CalendarDays } from '../components/Icons'


export function MyWeek({ folders, filters, setFilters, openFolder, openSource }: {
  folders?: Folder[]; filters: WeekFilters; setFilters: (value: WeekFilters) => void
  openFolder: (id: string) => void; openSource: (source: LibrarySource) => void
}) {
  const day = useDay()
  const labels = weekLabels(), project = projectLabels()
  const [tasks, setTasks] = useState<ProjectTaskInFolder[]>()
  const [readFailed, setReadFailed] = useState(false)
  const [saveFailed, setSaveFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [saving, setSaving] = useState<string>()
  const [viewing, setViewing] = useState<ProjectTaskInFolder>()
  const opener = useRef<HTMLButtonElement>(null)
  const scroll = useScrollMemory<HTMLDivElement>('my-week', !!tasks)
  const sectionHeading = useRef<HTMLHeadingElement>(null)

  useEffect(() => {
    let version = 0
    const load = () => {
      const request = ++version
      void window.yogurt.folders.allProjectTasks().then(items => {
        if (request === version) { setTasks(items); setReadFailed(false) }
      }, () => { if (request === version) setReadFailed(true) })
    }
    const unwatchFolders = window.yogurt.folders.onChange(load)
    const unwatchMeetings = window.yogurt.meetings.onChange(load)
    load()
    return () => { version++; unwatchFolders(); unwatchMeetings() }
  }, [attempt])

  const folder = folders && !folders.some(item => item.id === filters.folder) ? '' : filters.folder
  const owners = useMemo(() => {
    const options = new Map<string, string>()
    for (const task of tasks ?? []) {
      if (folder && folder !== task.folderId) continue
      const key = taskOwnerKey(task.owner)
      if (!options.has(key)) options.set(key, key === unassignedOwner ? labels.unassigned : task.owner.trim())
    }
    return [...options].sort((a, b) => a[1].localeCompare(b[1], language()))
  }, [tasks, folder, labels.unassigned])
  const owner = tasks && !owners.some(([id]) => id === filters.owner) ? '' : filters.owner
  const results = weekTasks(tasks ?? [], { folder, owner, view: filters.view }, new Date(day))
  const changeStatus = async (item: ProjectTaskInFolder, status: TaskStatus) => {
    if (saving) return
    setSaving(item.id); setSaveFailed(false)
    try {
      if (!await window.yogurt.folders.setProjectTaskStatus(item.folderId, item.id, status)) throw new Error()
      if (filters.view === 'done' || status === 'done' || filters.view === 'waiting' && status !== 'waiting') {
        sectionHeading.current?.focus({ preventScroll: true })
      }
      setTasks(current => current?.map(task => task.id === item.id ? { ...task, status } : task))
    } catch { setSaveFailed(true) } finally { setSaving(undefined) }
  }

  return <div className="native-folder"><div ref={scroll} className="native-library" data-testid="my-week" tabIndex={-1}>
    <header className="library-page-heading">
      <div className="min-w-0">
        <h1 ref={sectionHeading} tabIndex={-1}>{labels.title}</h1>
        <p className="list-page-sub">{new Intl.DateTimeFormat(language(), { dateStyle: 'full' }).format(new Date(day))}</p>
      </div>
    </header>
    <div className="grid gap-5 pb-8">
      {!!tasks?.length && <div className="week-filters">
        <label>{labels.project}
          <select className="week-select" value={folder} onChange={e => setFilters({ ...filters, folder: e.target.value, owner: '' })}>
            <option value="">{labels.allProjects}</option>
            {folders?.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
          </select>
        </label>
        <label>{project.owner}
          <select className="week-select" value={owner} onChange={e => setFilters({ ...filters, folder, owner: e.target.value })}>
            <option value="">{labels.allOwners}</option>
            {owners.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
          </select>
        </label>
      </div>}
      {!!tasks?.length && <div className="week-views" aria-label={labels.title} role="group">
        {weekViews.map(view => <button type="button" key={view} aria-pressed={filters.view === view}
          onClick={() => setFilters({ folder, owner, view })}>
          {labels[view]}{tasks && <span className={view === 'overdue' && results.counts[view] ? 'text-danger' : 'text-muted'}>{results.counts[view]}</span>}
        </button>)}
      </div>}
      {readFailed && <InlineError testId="week-read-error" retry={() => setAttempt(value => value + 1)} />}
      {saveFailed && <InlineError testId="week-status-error">{t("Couldn't save your changes")}</InlineError>}
      {!tasks && !readFailed && <p role="status" className="text-sm text-muted">{t('Preparing…')}</p>}
      {tasks && !weekGroups.some(group => results.groups[group].length > 0) && <section role="status" data-testid="week-empty" className="library-empty empty-state week-empty-state">
        <div className="empty-state-content">
          <div className="empty-tile"><CalendarDays size={22} aria-hidden="true" /></div>
          <h2>{tasks.length ? sysLabels().weekNoMatchTitle : sysLabels().weekEmptyTitle}</h2>
          <p>{tasks.length ? labels.noTasks : sysLabels().weekEmptyHint}</p>
          {tasks.length ? <button type="button" className="workspace-button" onClick={() => setFilters({ folder: '', owner: '', view: 'active' })}>{sysLabels().clearFilters}</button>
            : <button type="button" className="workspace-button primary" data-testid="week-empty-action" onClick={() => window.yogurt.nav.go('/')}>{sysLabels().seeMeetings}</button>}
        </div>
      </section>}
      {weekGroups.map(group => results.groups[group].length > 0 && <section key={group} className="week-group" aria-labelledby={`week-${group}`}>
        <h2 id={`week-${group}`}>{group === 'week' ? labels.upcoming : labels[group]}</h2>
        <ul className="week-list">
          {results.groups[group].map(item => <li key={item.id} className="week-item" data-status={item.status}>
            <div className="min-w-[min(13rem,100%)] flex-1">
              <p className="week-item-title">{item.title}</p>
              <TaskMetadata task={item} />
              <p className="sys-meta sys-links">
                <button type="button" className="text-action text-start" onClick={() => openFolder(item.folderId)}>{item.folderName}</button>
                {item.source && <button type="button" className="text-action text-start" onClick={() => item.source && openSource(item.source)}>
                  {item.atMs != null ? sysLabels().sourceAt(item.source.title || t('Untitled meeting'), taskTime(item.atMs)) : item.source.title || t('Untitled meeting')}
                </button>}
                {item.snapshot && <button type="button" className="text-action" onClick={e => { opener.current = e.currentTarget; setViewing(item) }}>{snapshotLabels().open}</button>}
              </p>
            </div>
            <select className="week-status" aria-label={`${project.status} · ${item.title}`} value={item.status} disabled={!!saving}
              onChange={e => void changeStatus(item, e.target.value as TaskStatus)}>
              {taskStatuses.map(status => <option key={status} value={status}>{project[status]}</option>)}
            </select>
          </li>)}
        </ul>
      </section>)}
    </div>
    {viewing?.snapshot && <SnapshotDialog snapshot={viewing.snapshot} onClose={() => {
      setViewing(undefined); opener.current?.focus({ preventScroll: true })
    }} openSource={viewing.source ? () => { setViewing(undefined); if (viewing.source) openSource(viewing.source) } : undefined} />}
  </div></div>
}
