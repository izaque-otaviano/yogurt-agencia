import { useEffect, useState } from 'react'
import type { Folder, LibrarySource } from '../../../shared/types'
import type { MeetingBrief } from '../../../shared/projectTasks'
import { language, t } from '../../../shared/i18n'
import { projectLabels } from '../projectLabels'
import { InlineError } from './InlineError'
import { Modal, ModalClose } from './Modal'
import { TaskMetadata } from './ProjectTasks'
import { flowLabels } from '../flowLabels'

export function MeetingPreparation({ title, before, meetingId, initialFolderId, openSource, onClose }: {
  title?: string; before: number; meetingId?: string; initialFolderId?: string
  openSource: (source: LibrarySource) => void; onClose: () => void
}) {
  const label = projectLabels()
  const [folders, setFolders] = useState<Folder[]>()
  const [folderId, setFolderId] = useState(initialFolderId ?? '')
  const [brief, setBrief] = useState<MeetingBrief>()
  const [failed, setFailed] = useState(false)
  const [folderFailed, setFolderFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let active = true
    setFolderFailed(false)
    const related = meetingId ? window.yogurt.folders.of(meetingId) : Promise.resolve([])
    void Promise.all([window.yogurt.folders.list(), related]).then(([all, linked]) => {
      if (!active) return
      setFolders(all)
      const suggested = linked.length === 1 ? linked[0].id : ''
      setFolderId(current => all.some(folder => folder.id === current) ? current : suggested)
    }, () => { if (active) setFolderFailed(true) })
    return () => { active = false }
  }, [meetingId, attempt])

  useEffect(() => {
    if (!folderId) return
    let active = true
    setBrief(undefined); setFailed(false)
    void window.yogurt.folders.meetingBrief(folderId, before).then(value => {
      if (active) setBrief(value)
    }, () => { if (active) setFailed(true) })
    return () => { active = false }
  }, [folderId, before, attempt])

  const questions = brief?.tasks.filter(task => task.status === 'waiting')
  const review = (source: LibrarySource) => <button type="button" className="text-action text-start" onClick={() => openSource(source)}>
    {source.title || t('Untitled meeting')}
  </button>
  const retry = () => setAttempt(n => n + 1)
  return <Modal title={label.prepare} description={title} testId="meeting-preparation" onCancel={onClose}>
    <div className="modal-actions">
      {!!folders?.length && <label className="grid gap-1 text-xs text-muted">{t('Folder')}
        <select data-dialog-focus className="w-full rounded-lg border border-line bg-[var(--control)] p-2 text-sm text-ink" value={folderId}
          onChange={e => { setBrief(undefined); setFailed(false); setFolderId(e.target.value) }}>
          <option value="">{label.choose}</option>
          {folders.map(folder => <option key={folder.id} value={folder.id}>{folder.name}</option>)}
        </select>
      </label>}
      {!folders && !folderFailed && <p role="status" className="text-xs text-muted">{t('Preparing…')}</p>}
      {folders?.length === 0 && <p className="text-xs text-muted">{label.noFolders}</p>}
      {(failed || folderFailed) && <InlineError testId="meeting-brief-error" retry={retry} />}
      {folders && !!folderId && !brief && !failed && !folderFailed && <p role="status" className="text-xs text-muted">{t('Preparing…')}</p>}
      {brief && !brief.tasks.length && !brief.recent.length && <p className="rounded-lg border border-line p-3 text-xs text-muted">{label.noBrief}</p>}
      {brief && !!brief.tasks.length && <section className="mt-2">
        <h3 className="mb-1 text-sm font-semibold">{label.openTasks}</h3>
        <ul className="divide-y divide-[var(--line)] rounded-lg border border-line px-3">
          {brief.tasks.map(task => <li key={task.id} className="py-2">
            <p className="break-words text-xs font-medium">{task.title}</p>
            <p className="mt-1 text-xs text-muted">{label[task.status]}</p>
            <TaskMetadata task={task} />
          </li>)}
        </ul>
      </section>}
      {brief && !!brief.recent.length && <section className="mt-2">
        <h3 className="mb-1 text-sm font-semibold">{label.approvals}</h3>
        {!brief.recent.some(item => item.approvals.length > 0) && <p className="mb-1 text-xs text-muted">{label.noApprovals}</p>}
        {brief.recent.map(({ source, approvals, decisions }) => <div className="border-b border-line py-2 text-xs" key={source.meetingId}>
          <div className="flex flex-wrap justify-between gap-1">{review(source)}<time className="text-muted" dateTime={new Date(source.startedAt).toISOString()}>
            {new Intl.DateTimeFormat(language(), { dateStyle: 'medium' }).format(source.startedAt)}
          </time></div>
          {!!approvals.length && <ul className="mt-1 list-disc space-y-1 ps-4">{approvals.map((item, i) => <li key={i}>{item}</li>)}</ul>}
          {/* Goma: what the summary lists as decided, when no approval was recorded (the reminder's line comes from here) */}
          {!approvals.length && !!decisions?.length && <><p className="mt-1 text-muted">{flowLabels().decided}</p>
            <ul className="mt-1 list-disc space-y-1 ps-4">{decisions.slice(0, 3).map((item, i) => <li key={i}>{item}</li>)}</ul></>}
        </div>)}
      </section>}
      {!!questions?.length && <section className="mt-2">
        <h3 className="mb-1 text-sm font-semibold">{label.confirm}</h3>
        <ul className="list-disc space-y-1 ps-4 text-xs">{questions.map(task => <li key={task.id}>{label.waitingQuestion} · {task.title}</li>)}</ul>
      </section>}
      <ModalClose type="button" className="workspace-button">{t('Close')}</ModalClose>
    </div>
  </Modal>
}
