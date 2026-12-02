import { useEffect, useRef, useState } from 'react'
import type { FolderMeetingChoice, LibrarySource } from '../../../shared/types'
import type { Segment } from '../../../main/store'
import { taskStatuses, type ProjectTask, type TaskStatus } from '../../../shared/projectTasks'
import { language, t } from '../../../shared/i18n'
import { projectLabels, taskTime } from '../projectLabels'
import { InlineError } from './InlineError'
import { Modal, ModalClose } from './Modal'
import type { Snapshot } from '../../../shared/snapshots'
import { snapshotLabels } from '../snapshotLabels'
import { SnapshotDialog, SnapshotImage } from './MeetingSnapshots'
import { sysLabels } from '../sysLabels'

const field = 'min-w-0 w-full rounded-lg border border-line bg-[var(--control)] px-2.5 py-2 text-sm text-ink'
const group = 'grid gap-1 text-xs text-muted'

export function ProjectTasks({ folderId, openSource }: {
  folderId: string; openSource: (source: LibrarySource) => void
}) {
  const label = projectLabels()
  const [tasks, setTasks] = useState<ProjectTask[]>()
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [editing, setEditing] = useState<ProjectTask | 'new'>()
  const [viewing, setViewing] = useState<ProjectTask>()
  const [pending, setPending] = useState(false)
  const [saveFailed, setSaveFailed] = useState(false)
  const trigger = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    let version = 0
    const load = () => {
      const request = ++version
      void window.yogurt.folders.projectTasks(folderId).then(list => {
        if (request === version) { setTasks(list); setFailed(false) }
      }, () => { if (request === version) setFailed(true) })
    }
    const unwatchFolders = window.yogurt.folders.onChange(load)
    const unwatchMeetings = window.yogurt.meetings.onChange(load)
    load()
    return () => { version++; unwatchFolders(); unwatchMeetings() }
  }, [folderId, attempt])

  const changeStatus = async (task: ProjectTask, status: TaskStatus) => {
    setPending(true); setSaveFailed(false)
    try {
      if (!await window.yogurt.folders.setProjectTaskStatus(folderId, task.id, status)) throw new Error()
      setTasks(list => list?.map(item => item.id === task.id ? { ...item, status } : item))
    } catch { setSaveFailed(true) } finally { setPending(false) }
  }

  return <section aria-label={label.tasks} data-testid="project-tasks" className="grid gap-3 pb-6">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h2 className="sys-section-title">{label.tasks}</h2>
      <button type="button" className="workspace-button primary" onClick={e => { trigger.current = e.currentTarget; setEditing('new') }}>{label.newTask}</button>
    </div>
    {failed && <InlineError testId="project-tasks-error" retry={() => setAttempt(n => n + 1)} />}
    {saveFailed && <InlineError testId="project-task-status-error">{t("Couldn't save your changes")}</InlineError>}
    {!tasks && !failed && <p role="status" className="text-sm text-muted">{t('Preparing…')}</p>}
    {tasks?.length === 0 && <div className="sys-inline-empty"><strong>{sysLabels().tasksEmptyTitle}</strong><p>{sysLabels().tasksEmptyHint}</p></div>}
    {!!tasks?.length && <ul className="week-list">
      {tasks.map(task => <li key={task.id} className="week-item" data-status={task.status}>
        <div className="min-w-[min(13rem,100%)] flex-1">
          <p className="week-item-title">{task.title}</p>
          <TaskMetadata task={task} />
          {(task.source || task.snapshot) && <p className="sys-meta sys-links">
            {task.source && <button type="button" className="text-action text-start" onClick={() => task.source && openSource(task.source)}>
              {task.atMs != null ? sysLabels().sourceAt(task.source.title || t('Untitled meeting'), taskTime(task.atMs)) : task.source.title || t('Untitled meeting')}
            </button>}
            {task.snapshot && <button type="button" className="text-action" onClick={e => { trigger.current = e.currentTarget; setViewing(task) }}>
              {snapshotLabels().open}
            </button>}
          </p>}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select aria-label={`${label.status} · ${task.title}`} value={task.status} disabled={pending} className="week-status"
            onChange={e => void changeStatus(task, e.target.value as TaskStatus)}>
            {taskStatuses.map(status => <option key={status} value={status}>{label[status]}</option>)}
          </select>
          <button type="button" className="workspace-button" onClick={e => { trigger.current = e.currentTarget; setEditing(task) }}>{t('Edit')}</button>
        </div>
      </li>)}
    </ul>}
    {editing && <TaskEditor folderId={folderId} task={editing === 'new' ? undefined : editing} onClose={() => {
      setEditing(undefined); trigger.current?.focus({ preventScroll: true })
    }} />}
    {viewing?.snapshot && <SnapshotDialog snapshot={viewing.snapshot} onClose={() => {
      setViewing(undefined); trigger.current?.focus({ preventScroll: true })
    }} openSource={viewing.source ? () => { setViewing(undefined); openSource(viewing.source!) } : undefined} />}
  </section>
}

export function TaskMetadata({ task }: { task: ProjectTask }) {
  const label = projectLabels()
  if (!task.owner && !task.due) return null
  const due = task.due ? new Intl.DateTimeFormat(language(), { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(task.due)) : ''
  // one sentence: who does it and by when (the labels stay for screen readers)
  return <p className="sys-meta" aria-label={[task.owner && `${label.owner}: ${task.owner}`, due && `${label.due}: ${due}`].filter(Boolean).join(', ')}>
    {task.due ? <time dateTime={task.due}>{sysLabels().taskLine(task.owner.trim(), due)}</time> : sysLabels().taskLine(task.owner.trim(), '')}
  </p>
}

function TaskEditor({ folderId, task, onClose }: { folderId: string; task?: ProjectTask; onClose: () => void }) {
  const label = projectLabels()
  const [title, setTitle] = useState(task?.title ?? '')
  const [owner, setOwner] = useState(task?.owner ?? '')
  const [due, setDue] = useState(task?.due ?? '')
  const [meetingId, setMeetingId] = useState(task?.meetingId ?? '')
  const [atMs, setAtMs] = useState(task?.snapshot?.atMs === task?.atMs ? null : task?.atMs ?? null)
  const [snapshotId, setSnapshotId] = useState(task?.snapshotId ?? '')
  const [snapshots, setSnapshots] = useState<Snapshot[]>(task?.snapshot ? [task.snapshot] : [])
  const [choices, setChoices] = useState<FolderMeetingChoice[]>([])
  const [lines, setLines] = useState<Segment[]>([])
  const [query, setQuery] = useState('')
  const [sourceFailed, setSourceFailed] = useState(false)
  const [transcriptFailed, setTranscriptFailed] = useState(false)
  const [snapshotsFailed, setSnapshotsFailed] = useState(false)
  const [error, setError] = useState(false)
  const [busy, setBusy] = useState(false)
  const [closing, setClosing] = useState(false)
  useEffect(() => {
    let active = true
    void window.yogurt.folders.meetingChoices(folderId).then(all => {
      if (active) setChoices(all.filter(m => m.inFolder))
    }, () => { if (active) setSourceFailed(true) })
    return () => { active = false }
  }, [folderId])
  useEffect(() => {
    if (!meetingId) return
    let active = true
    void window.yogurt.transcript.get(meetingId).then(all => { if (active) setLines(all) },
      () => { if (active) setTranscriptFailed(true) })
    void window.yogurt.snapshots.list(meetingId).then(all => {
      if (active) {
        setSnapshots(all)
        setSnapshotId(current => all.some(item => item.id === current) ? current : '')
      }
    }, () => { if (active) setSnapshotsFailed(true) })
    return () => { active = false }
  }, [meetingId])
  // Keep the selected timestamp visible while searching for another excerpt.
  const selectedLine = lines.find(line => line.startMs === atMs)
  const selectedSnapshot = snapshots.find(item => item.id === snapshotId)
  const matches = lines.filter(line => line.startMs !== atMs && line.text.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase())).slice(0, 24)

  return <Modal title={task ? label.editTask : label.newTask} testId="project-task-editor" busy={busy} closing={closing} onCancel={onClose}>
    <form className="modal-actions" onSubmit={async e => {
      e.preventDefault()
      if (busy || closing || !title.trim()) return
      setBusy(true); setError(false)
      try {
        if (!await window.yogurt.folders.saveProjectTask(folderId, { title, owner, due, meetingId: meetingId || null, atMs, snapshotId: snapshotId || null }, task?.id)) throw new Error()
        setClosing(true)
      } catch { setError(true) } finally { setBusy(false) }
    }}>
      <label className={group}>{t('Title')}<input className={field} data-dialog-focus required maxLength={240} value={title} onChange={e => setTitle(e.target.value)} /></label>
      <label className={group}>{label.owner}<input className={field} maxLength={100} value={owner} onChange={e => setOwner(e.target.value)} /></label>
      <label className={group}>{label.due}<input className={field} type="date" value={due} onChange={e => setDue(e.target.value)} /></label>
      <label className={group}>{label.source}<select className={field} value={meetingId} onChange={e => {
        setMeetingId(e.target.value); setAtMs(null); setQuery(''); setLines([]); setTranscriptFailed(false)
        setSnapshotId(''); setSnapshots([]); setSnapshotsFailed(false)
      }}>
        <option value="">—</option>
        {meetingId && !choices.some(m => m.id === meetingId) && <option value={meetingId}>{task?.source?.title || t('Untitled meeting')}</option>}
        {choices.map(m => <option key={m.id} value={m.id}>{m.title || t('Untitled meeting')}</option>)}
      </select></label>
      {meetingId && (!!lines.length || atMs != null) && <>
        <input type="search" className={field} aria-label={t('Search the transcript')} placeholder={t('Search the transcript')} value={query} onChange={e => setQuery(e.target.value)} />
        <label className={group}>{label.excerpt}<select className={field} value={atMs ?? ''} onChange={e => setAtMs(e.target.value === '' ? null : Number(e.target.value))}>
          <option value="">{selectedSnapshot ? snapshotLabels().time : label.noExcerpt}</option>
          {atMs != null && <option value={atMs}>{taskTime(atMs)} {selectedLine?.text.slice(0, 90)}</option>}
          {matches.map(line => <option value={line.startMs} key={line.id}>{taskTime(line.startMs)} {line.text.slice(0, 90)}</option>)}
        </select></label>
      </>}
      {!!snapshots.length && <label className={group}>{snapshotLabels().attach}
        <select className={field} value={snapshotId} onChange={e => setSnapshotId(e.target.value)}>
          <option value="">{snapshotLabels().noAttachment}</option>
          {snapshots.map(item => <option key={item.id} value={item.id}>{taskTime(item.atMs)} · {item.windowTitle || snapshotLabels().window}</option>)}
        </select>
      </label>}
      {selectedSnapshot && <SnapshotImage key={selectedSnapshot.id} snapshot={selectedSnapshot} />}
      {(sourceFailed || transcriptFailed || snapshotsFailed) && <InlineError testId="project-task-source-error" className="inline-error-in-dialog" />}
      {error && <p role="alert" className="text-xs text-danger">{t("Couldn't save your changes")}</p>}
      <button type="submit" disabled={busy || closing || !title.trim()} className="modal-button primary">{busy ? t('Saving…') : t('Save')}</button>
      <ModalClose type="button" disabled={busy || closing} className="workspace-button">{t('Cancel')}</ModalClose>
    </form>
  </Modal>
}
