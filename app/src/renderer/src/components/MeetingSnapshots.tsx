import { useEffect, useRef, useState } from 'react'
import type { Snapshot, SnapshotError, SnapshotWindow } from '../../../shared/snapshots'
import type { LibrarySource } from '../../../shared/types'
import { t } from '../../../shared/i18n'
import { snapshotLabels } from '../snapshotLabels'
import { taskTime } from '../projectLabels'
import { InlineError } from './InlineError'
import { Modal, ModalClose } from './Modal'

export function MeetingSnapshots({ id, title, startedAt, capturing, canCapture, onSource }: {
  id: string; title: string; startedAt: number; capturing: boolean; canCapture: boolean
  onSource: (source: LibrarySource) => void
}) {
  const labels = snapshotLabels()
  const [items, setItems] = useState<Snapshot[]>([])
  const [mode, setMode] = useState<'capture' | 'gallery'>()
  const [chosen, setChosen] = useState<Snapshot>()
  const trigger = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    let version = 0
    const load = () => {
      const request = ++version
      void window.yogurt.snapshots.list(id).then(list => { if (request === version) setItems(list) }, () => {})
    }
    const off = window.yogurt.meetings.onChange(load)
    load()
    return () => { version++; off() }
  }, [id])

  const close = () => { setMode(undefined); trigger.current?.focus({ preventScroll: true }) }
  const view = chosen ?? items.at(-1)
  if (!capturing && !items.length && !mode) return null
  return <>
    <div className="mt-3 flex flex-wrap gap-2">
      {capturing && <button type="button" data-testid="capture-window" disabled={!canCapture}
        className="workspace-button" onClick={e => { trigger.current = e.currentTarget; setMode('capture') }}>{labels.capture}</button>}
      {!!items.length && <button type="button" className="workspace-button" onClick={e => {
        trigger.current = e.currentTarget; setChosen(undefined); setMode('gallery')
      }}>{labels.snapshots} <span className="text-muted">{items.length}</span></button>}
    </div>
    {mode === 'capture' && <CapturePicker id={id} onClose={close} onSaved={snapshot => {
      setItems(list => list.some(item => item.id === snapshot.id) ? list : [...list, snapshot])
      setChosen(snapshot); setMode('gallery')
    }} />}
    {mode === 'gallery' && view && <SnapshotDialog key={view.id} snapshot={view} snapshots={items} choose={setChosen} onClose={close}
      openSource={() => { close(); onSource({ n: 1, meetingId: id, title, startedAt, atMs: view.atMs }) }}
      onRemove={async () => {
        if (!await window.yogurt.snapshots.delete(id, view.id)) return false
        if (!items.some(item => item.id !== view.id)) close()
        setItems(list => list.filter(item => item.id !== view.id))
        setChosen(undefined)
        return true
      }} />}
  </>
}

function CapturePicker({ id, onClose, onSaved }: { id: string; onClose: () => void; onSaved: (snapshot: Snapshot) => void }) {
  const labels = snapshotLabels()
  const [windows, setWindows] = useState<SnapshotWindow[]>()
  const [source, setSource] = useState('')
  const [error, setError] = useState<SnapshotError>()
  const [attempt, setAttempt] = useState(0)
  const [busy, setBusy] = useState(false)
  const messages: Record<SnapshotError, string> = { permission: labels.permission, unavailable: labels.unavailable, window: labels.windowGone, failed: labels.failed }

  useEffect(() => {
    let active = true
    setWindows(undefined); setError(undefined)
    void window.yogurt.snapshots.windows(id).then(result => {
      if (!active) return
      if (result.ok) {
        setWindows(result.value)
        setSource(current => result.value.some(item => item.id === current) ? current : '')
      } else setError(result.error)
    }, () => { if (active) setError('failed') })
    return () => { active = false }
  }, [id, attempt])

  return <Modal testId="snapshot-picker" title={labels.capture} onCancel={onClose} busy={busy}>
    <form className="modal-actions" onSubmit={async e => {
      e.preventDefault()
      if (!source || busy) return
      setBusy(true); setError(undefined)
      try {
        const result = await window.yogurt.snapshots.capture(id, source)
        if (result.ok) { onSaved(result.value); return }
        setError(result.error)
      } catch { setError('failed') }
      finally { setBusy(false) }
    }}>
      {!windows && !error && <p role="status" className="text-xs text-muted">{t('Preparing…')}</p>}
      {windows && !!windows.length && <label className="grid gap-1 text-xs text-muted">{labels.window}
        <select data-dialog-focus required disabled={busy} value={source} onChange={e => setSource(e.target.value)}
          className="w-full rounded-lg border border-line bg-[var(--control)] p-2 text-sm text-ink">
          <option value="">{labels.choose}</option>
          {windows.map(w => <option key={w.id} value={w.id}>{w.title || labels.window}</option>)}
        </select>
      </label>}
      {windows?.length === 0 && <p className="text-xs text-muted">{labels.noWindows}</p>}
      {error && <InlineError testId="snapshot-capture-error" className="inline-error-in-dialog">{messages[error]}</InlineError>}
      {error === 'permission' && <button type="button" className="workspace-button" onClick={() => void window.yogurt.permissions.open('systemAudio').catch(() => setError('failed'))}>{t('Open System Settings')}</button>}
      {(!windows?.length || error) && !busy && <button type="button" className="workspace-button" onClick={() => setAttempt(n => n + 1)}>{t('Try again')}</button>}
      {!!windows?.length && <button type="submit" disabled={busy || !source} className="modal-button primary">{busy ? t('Preparing…') : labels.capture}</button>}
      <ModalClose type="button" disabled={busy} className="workspace-button">{t('Cancel')}</ModalClose>
    </form>
  </Modal>
}

export function SnapshotImage({ snapshot }: { snapshot: Snapshot }) {
  const [image, setImage] = useState<string | null>()
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    let active = true
    setImage(undefined)
    void window.yogurt.snapshots.image(snapshot.meetingId, snapshot.id).then(value => { if (active) setImage(value) },
      () => { if (active) setImage(null) })
    return () => { active = false }
  }, [snapshot.meetingId, snapshot.id, attempt])
  return image === undefined ? <p role="status" className="text-xs text-muted">{t('Preparing…')}</p>
    : image === null ? <InlineError testId="snapshot-image-error" retry={() => setAttempt(n => n + 1)} />
      : <img src={image} alt={snapshot.windowTitle || snapshotLabels().window} className="max-h-[60vh] w-full rounded-lg border border-line bg-bg object-contain" />
}

export function SnapshotDialog({ snapshot, snapshots, choose, onClose, openSource, onRemove }: {
  snapshot: Snapshot; snapshots?: Snapshot[]; choose?: (snapshot: Snapshot) => void
  onClose: () => void; openSource?: () => void; onRemove?: () => Promise<boolean>
}) {
  const labels = snapshotLabels()
  const [confirming, setConfirming] = useState(false)
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  const time = taskTime(snapshot.atMs)
  return <Modal testId="snapshot-viewer" title={labels.snapshots} description={`${snapshot.windowTitle || labels.window} · ${time}`}
    onCancel={onClose} busy={busy}>
    <div className="modal-actions">
      {snapshots && snapshots.length > 1 && choose && <label className="grid gap-1 text-xs text-muted">{labels.snapshots}
        <select value={snapshot.id} disabled={busy} className="w-full rounded-lg border border-line bg-[var(--control)] p-2 text-sm text-ink"
          onChange={e => { const next = snapshots.find(item => item.id === e.target.value); if (next) choose(next) }}>
          {snapshots.map(item => <option key={item.id} value={item.id}>{taskTime(item.atMs)} · {item.windowTitle || labels.window}</option>)}
        </select>
      </label>}
      <SnapshotImage key={snapshot.id} snapshot={snapshot} />
      {openSource && <button type="button" disabled={busy} className="modal-button primary" onClick={openSource}>{t('Open in transcript')}</button>}
      {onRemove && !confirming && <button type="button" className="workspace-button" onClick={() => setConfirming(true)}>{labels.remove}</button>}
      {onRemove && confirming && <>
        <p role="status" className="text-xs text-muted">{labels.deleteConfirm}</p>
        <button type="button" className="modal-button danger" disabled={busy} onClick={async () => {
          setBusy(true); setFailed(false)
          try { if (!await onRemove()) setFailed(true) }
          catch { setFailed(true) }
          finally { setBusy(false) }
        }}>{labels.remove}</button>
        <button type="button" className="workspace-button" disabled={busy} onClick={() => { setConfirming(false); setFailed(false) }}>{t('Cancel')}</button>
      </>}
      {failed && <InlineError testId="snapshot-delete-error" />}
      <ModalClose type="button" disabled={busy} data-dialog-cancel className="workspace-button">{t('Close')}</ModalClose>
    </div>
  </Modal>
}
