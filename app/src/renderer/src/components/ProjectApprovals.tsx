import { useEffect, useMemo, useRef, useState } from 'react'
import type { Segment } from '../../../main/store'
import type { Folder, LibrarySource } from '../../../shared/types'
import type { Snapshot } from '../../../shared/snapshots'
import { APPROVAL_LIMITS, approvalText, type ProjectApproval } from '../../../shared/projectApprovals'
import { language, t } from '../../../shared/i18n'
import { approvalLabels } from '../approvalLabels'
import { projectLabels, taskTime } from '../projectLabels'
import { snapshotLabels } from '../snapshotLabels'
import { InlineError } from './InlineError'
import { Modal, ModalClose } from './Modal'
import { SnapshotDialog, SnapshotImage } from './MeetingSnapshots'
import { toasts } from './TrashToast'
import { MemberSelector, type Member } from '@/components/ui/member-selector'
import { avatarFor } from '@/lib/avatar'

const field = 'w-full min-w-0 rounded-lg border border-line bg-[var(--control)] px-2.5 py-2 text-sm text-ink'
const control = 'grid min-w-0 gap-1 text-xs text-muted'

export function ProjectApprovals({ folderId, openSource }: { folderId: string; openSource: (source: LibrarySource) => void }) {
  const label = approvalLabels()
  const [items, setItems] = useState<ProjectApproval[]>()
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [viewing, setViewing] = useState<ProjectApproval>()
  const opener = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    let version = 0
    const load = () => {
      const request = ++version
      void window.yogurt.folders.projectApprovals(folderId).then(list => {
        if (request === version) { setItems(list); setFailed(false) }
      }, () => { if (request === version) setFailed(true) })
    }
    const unwatchFolders = window.yogurt.folders.onChange(load)
    const unwatchMeetings = window.yogurt.meetings.onChange(load)
    load()
    return () => { version++; unwatchFolders(); unwatchMeetings() }
  }, [folderId, attempt])

  return <section aria-label={label.history} data-testid="project-approvals" className="grid gap-3 pb-6">
    <h2 className="text-base font-semibold">{label.history}</h2>
    {failed && <InlineError testId="approval-history-error" retry={() => setAttempt(n => n + 1)} />}
    {!items && !failed && <p role="status" className="text-sm text-muted">{t('Preparing…')}</p>}
    {items?.length === 0 && <p className="rounded-xl border border-line bg-card p-4 text-sm text-muted">{label.empty}</p>}
    {!!items?.length && <ul className="divide-y divide-[var(--line)] rounded-xl border border-line bg-card">
      {items.map(item => <li key={item.id} className="grid gap-2 px-4 py-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="min-w-0 break-words text-sm font-semibold">{item.title} · {item.version}</h3>
          <span className={item.replaced ? 'text-xs text-muted' : 'rounded bg-accent-soft px-2 py-0.5 text-xs text-ink'}>
            {item.replaced ? label.replaced : label.current}
          </span>
        </div>
        <p className="break-words text-xs text-muted">{label.approvedBy} · {item.approvedBy}</p>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
          <time className="text-muted" dateTime={new Date(item.meetingAt).toISOString()}>
            {new Intl.DateTimeFormat(language(), { dateStyle: 'medium' }).format(item.meetingAt)}
          </time>
          {item.source ? <button type="button" className="text-action text-start" onClick={() => item.source && openSource(item.source)}>
            {item.meetingTitle || t('Untitled meeting')}{item.atMs != null ? ` · ${taskTime(item.atMs)}` : ''}
          </button> : <span className="text-muted">{item.meetingTitle || t('Untitled meeting')}</span>}
          {item.snapshot && <button type="button" className="text-action" onClick={e => { opener.current = e.currentTarget; setViewing(item) }}>
            {snapshotLabels().open}
          </button>}
        </div>
        {item.previousVersion && <p className="text-xs text-muted">{label.replace} · {item.previousVersion}</p>}
      </li>)}
    </ul>}
    {viewing?.snapshot && <SnapshotDialog snapshot={viewing.snapshot} onClose={() => {
      setViewing(undefined); opener.current?.focus({ preventScroll: true })
    }} openSource={viewing.source ? () => { setViewing(undefined); if (viewing.source) openSource(viewing.source) } : undefined} />}
  </section>
}

export function RecordApproval({ id, disabled = false, primary = false }: { id: string; disabled?: boolean; primary?: boolean }) {
  const [open, setOpen] = useState(false)
  const trigger = useRef<HTMLButtonElement>(null)
  return <>
    <button ref={trigger} type="button" className={primary ? 'workspace-button primary' : 'workspace-button'} aria-haspopup="dialog" disabled={disabled}
      onClick={() => setOpen(true)}>{approvalLabels().register}</button>
    {open && <ApprovalEditor meetingId={id} onClose={() => { setOpen(false); trigger.current?.focus({ preventScroll: true }) }} />}
  </>
}

function ApprovalEditor({ meetingId, onClose }: { meetingId: string; onClose: () => void }) {
  const label = approvalLabels(), project = projectLabels()
  const [folder, setFolder] = useState('')
  const [folders, setFolders] = useState<Folder[]>()
  const [members, setMembers] = useState<Folder[]>([])
  const [lines, setLines] = useState<Segment[]>([])
  const [snapshots, setSnapshots] = useState<Snapshot[]>([])
  const [approvals, setApprovals] = useState<ProjectApproval[]>()
  const [title, setTitle] = useState('')
  const [version, setVersion] = useState('')
  const [approvedBy, setApprovedBy] = useState('')
  const [attendees, setAttendees] = useState<Member[]>([])
  const [query, setQuery] = useState('')
  const [atMs, setAtMs] = useState<number | null>(null)
  const [snapshotId, setSnapshotId] = useState('')
  const [supersedesId, setSupersedesId] = useState('')
  const [readFailed, setReadFailed] = useState(false)
  const [historyFailed, setHistoryFailed] = useState(false)
  const [evidenceFailed, setEvidenceFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [historyAttempt, setHistoryAttempt] = useState(0)
  const [busy, setBusy] = useState(false)
  const [closing, setClosing] = useState(false)
  const [failed, setFailed] = useState(false)
  const request = useRef<{ id: string; payload: string }>(null)

  useEffect(() => {
    let active = true
    void Promise.all([window.yogurt.folders.list(), window.yogurt.folders.of(meetingId)]).then(([all, assigned]) => {
      if (!active) return
      setFolders(all); setMembers(assigned); setReadFailed(false)
      setFolder(current => all.some(item => item.id === current) ? current : assigned.length === 1 ? assigned[0].id : '')
    }, () => { if (active) setReadFailed(true) })
    return () => { active = false }
  }, [meetingId, attempt])

  useEffect(() => {
    let active = true
    void Promise.allSettled([window.yogurt.transcript.get(meetingId), window.yogurt.snapshots.list(meetingId)]).then(([text, images]) => {
      if (!active) return
      if (text.status === 'fulfilled') setLines(text.value)
      if (images.status === 'fulfilled') setSnapshots(images.value)
      setEvidenceFailed(text.status === 'rejected' || images.status === 'rejected')
    })
    return () => { active = false }
  }, [meetingId, attempt])

  useEffect(() => {
    let active = true
    void window.yogurt.meetings.get(meetingId).then(meeting => {
      if (active && meeting) setAttendees(meeting.attendees.map(person => ({ id: person.name || person.email || '', name: person.name || person.email || '', email: person.email ?? undefined })))
    }, () => {})
    return () => { active = false }
  }, [meetingId])

  // Who can approve: the meeting's people plus anyone named as a speaker, each drawn locally
  const people = useMemo(() => {
    const byName = new Map<string, Member>()
    for (const person of attendees) if (person.name.trim()) byName.set(person.name, person)
    for (const line of lines) if (line.speaker?.trim() && !byName.has(line.speaker)) byName.set(line.speaker, { id: line.speaker, name: line.speaker })
    return [...byName.values()].map(person => ({ ...person, avatar: avatarFor(person.name) }))
  }, [attendees, lines])
  const approverIds = splitNames(approvedBy).filter(name => people.some(person => person.id === name))

  useEffect(() => {
    if (!folder) return
    let active = true
    void window.yogurt.folders.projectApprovals(folder).then(items => {
      if (active) { setApprovals(items.filter(item => !item.replaced)); setHistoryFailed(false) }
    }, () => { if (active) setHistoryFailed(true) })
    return () => { active = false }
  }, [folder, historyAttempt])

  const currentLine = lines.find(line => line.startMs === atMs)
  const candidates = lines.filter(line => line.startMs !== atMs && line.text.toLowerCase().includes(query.trim().toLowerCase())).slice(0, 24)
  const snapshot = snapshots.find(item => item.id === snapshotId)
  const previous = approvals?.find(item => item.id === supersedesId)
  const values = approvalText({ title, version, approvedBy })
  return <Modal testId="approval-editor" title={label.register} onCancel={onClose} busy={busy} closing={closing}>
    <form className="modal-actions" onSubmit={async event => {
      event.preventDefault()
      if (busy || closing || !folder || !values || (supersedesId && !previous)) return
      setBusy(true); setFailed(false)
      try {
        const input = { ...values, atMs, snapshotId: snapshotId || null, supersedesId: previous?.id ?? null }
        const payload = JSON.stringify([folder, input])
        if (request.current?.payload !== payload) request.current = { id: crypto.randomUUID(), payload }
        if (!await window.yogurt.folders.recordApproval(request.current.id, folder, meetingId, input)) throw new Error()
        toasts.add({ title: label.saved }); setClosing(true)
      } catch {
        setFailed(true)
        if (supersedesId) setHistoryAttempt(n => n + 1)
      } finally { setBusy(false) }
    }}>
      {readFailed && <InlineError testId="approval-folders-error" retry={() => setAttempt(value => value + 1)} />}
      {!folders && !readFailed && <p role="status" className="text-xs text-muted">{t('Preparing…')}</p>}
      {folders?.length === 0 && <p className="text-xs text-muted">{label.noFolders}</p>}
      {!!folders?.length && <label className={control}>{t('Folder')}
        <select className={field} value={folder} disabled={busy} onChange={e => {
          setFolder(e.target.value); setSupersedesId(''); setApprovals(undefined); setHistoryFailed(false)
        }}>
          <option value="">{label.choose}</option>
          {folders.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
        </select>
      </label>}
      {folder && !members.some(item => item.id === folder) && <p className="text-xs text-muted">{label.addMeeting}</p>}
      {historyFailed && <InlineError testId="approval-previous-error" retry={() => setHistoryAttempt(n => n + 1)} />}
      {(!!approvals?.length || supersedesId) && <label className={control}>{label.replace}
        <select className={field} value={supersedesId} disabled={busy} onChange={e => {
          const item = approvals?.find(candidate => candidate.id === e.target.value)
          setSupersedesId(item?.id ?? '')
          if (item) setTitle(item.title)
        }}>
          <option value="">{label.noReplace}</option>
          {supersedesId && !previous && <option value={supersedesId} disabled>{label.previousUnavailable}</option>}
          {approvals?.map(item => <option key={item.id} value={item.id}>{item.title} · {item.version}</option>)}
        </select>
      </label>}
      <label className={control}>{label.deliverable}
        <input className={field} data-dialog-focus required readOnly={!!previous} maxLength={APPROVAL_LIMITS.title}
          value={title} onChange={e => setTitle(e.target.value)} />
      </label>
      {!!people.length && <MemberSelector members={people} selected={approverIds} maxVisible={5} label={label.pickApprovers}
        labels={{ add: label.memberAdd, search: label.memberSearch, empty: label.memberEmpty }}
        onChange={ids => setApprovedBy(joinNames(ids).slice(0, APPROVAL_LIMITS.approvedBy))} />}
      <div className="grid gap-2 sm:grid-cols-2">
        <label className={control}>{label.version}<input className={field} required maxLength={APPROVAL_LIMITS.version}
          value={version} onChange={e => setVersion(e.target.value)} /></label>
        <label className={control}>{label.approvedBy}<input className={field} required maxLength={APPROVAL_LIMITS.approvedBy}
          value={approvedBy} onChange={e => setApprovedBy(e.target.value)} /></label>
      </div>
      {!!lines.length && <>
        <input type="search" className={field} aria-label={t('Search the transcript')} placeholder={t('Search the transcript')}
          value={query} onChange={e => setQuery(e.target.value)} />
        <label className={control}>{project.excerpt}
          <select className={field} value={atMs ?? ''} onChange={e => setAtMs(e.target.value ? Number(e.target.value) : null)}>
            <option value="">{snapshot ? snapshotLabels().time : label.meetingNote}</option>
            {atMs != null && <option value={atMs}>{taskTime(atMs)} · {currentLine?.text.slice(0, 80)}</option>}
            {candidates.map(item => <option key={item.id} value={item.startMs}>{taskTime(item.startMs)} · {item.text.slice(0, 80)}</option>)}
          </select>
        </label>
      </>}
      {!!snapshots.length && <label className={control}>{label.attach}
        <select className={field} value={snapshotId} onChange={e => setSnapshotId(e.target.value)}>
          <option value="">{snapshotLabels().noAttachment}</option>
          {snapshots.map(item => <option key={item.id} value={item.id}>{taskTime(item.atMs)} · {item.windowTitle || snapshotLabels().window}</option>)}
        </select>
      </label>}
      {snapshot && <SnapshotImage key={snapshot.id} snapshot={snapshot} />}
      {evidenceFailed && <InlineError testId="approval-evidence-error" retry={() => setAttempt(n => n + 1)} />}
      {failed && <InlineError testId="approval-save-error">{t("Couldn't save your changes")}</InlineError>}
      <button type="submit" className="modal-button primary" disabled={busy || closing || !folder || !values || (!!supersedesId && !previous)}>
        {busy ? t('Saving…') : t('Save')}
      </button>
      <ModalClose type="button" disabled={busy || closing} className="workspace-button">{t('Cancel')}</ModalClose>
    </form>
  </Modal>
}

/** "Marina, Rafael e Paula" ↔ ['Marina', 'Rafael', 'Paula'], in the interface language */
function joinNames(names: string[]): string {
  return new Intl.ListFormat(language(), { type: 'conjunction' }).format(names)
}
function splitNames(text: string): string[] {
  return text.split(/\s*,\s*|\s+(?:e|and|y|et|und)\s+/i).map(name => name.trim()).filter(Boolean)
}
