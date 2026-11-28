import { useEffect, useState } from 'react'
import { language } from '../../../shared/i18n'
import { toPlainText } from '../../../shared/exportNotes'
import type { NoteVersion } from '../../../shared/noteVersions'
import { noteVersionLabels } from '../noteVersionLabels'
import { Modal, ModalClose } from './Modal'
import { InlineError } from './InlineError'

const PREVIEW = 180
const plain = (md: string) => toPlainText(md.replace(/<\/?mine>/g, ''))

/**
 * The summaries written over for this note, newest first: each can be read whole and put back. Restoring keeps the
 * summary there now as a version too, so nothing is lost either way. beforeUse saves the editor's last edits first.
 */
export function NoteVersions({ id, onClose, beforeUse }: { id: string; onClose: () => void; beforeUse: () => Promise<boolean> }) {
  const l = noteVersionLabels()
  const [versions, setVersions] = useState<NoteVersion[] | 'failed'>()
  const [open, setOpen] = useState<number>()
  const [busy, setBusy] = useState<number>()
  const [said, setSaid] = useState<{ text: string; error: boolean }>()
  const load = () => window.yogurt.notes.versions(id).then(setVersions, () => setVersions('failed'))
  useEffect(() => { void load() }, [id])

  const restore = async (v: NoteVersion) => {
    setBusy(v.id); setSaid(undefined)
    try {
      if (!await beforeUse()) { setSaid({ text: l.unsaved, error: true }); return }
      const r = await window.yogurt.notes.restoreVersion(id, v.id)
      if (r === 'restored') { setSaid({ text: l.restored, error: false }); setOpen(undefined); await load() }
      else setSaid({ text: r === 'busy' ? l.busy : l.failed, error: true })
    } catch { setSaid({ text: l.failed, error: true }) }
    finally { setBusy(undefined) }
  }

  const when = (ms: number) => new Date(ms).toLocaleString(language(), { dateStyle: 'medium', timeStyle: 'short' })
  return (
    <Modal testId="note-versions" title={l.title} description={l.description} onCancel={onClose} busy={busy !== undefined}>
      <div className="note-versions-body">
        {versions === undefined ? <p className="text-sm text-muted">{l.loading}</p>
          : versions === 'failed' ? <InlineError testId="note-versions-failed" className="inline-error-in-dialog"><span>{l.loadFailed}</span></InlineError>
          : !versions.length ? <p data-testid="note-versions-empty" className="text-sm text-muted">{l.empty}</p>
          : <ul data-testid="note-versions-list" className="note-versions-list">
            {versions.map((v) => {
              const text = plain(v.enhanced), shown = open === v.id
              return <li key={v.id} data-testid="note-version" className="note-version">
                <div className="flex flex-wrap items-baseline gap-x-2 text-xs text-muted">
                  <span className="font-medium text-ink">{when(v.createdAt)}</span>
                  <span>{l.reasons[v.reason] ?? v.reason}</span>
                  {v.edited && <span>· {l.yourEdits}</span>}
                </div>
                <p data-testid="note-version-text" className={`mt-1 text-sm whitespace-pre-wrap break-words ${shown ? 'note-version-full' : ''}`}>
                  {shown || text.length <= PREVIEW ? text : `${text.slice(0, PREVIEW).trimEnd()}…`}
                </p>
                <div className="mt-2 flex gap-2">
                  {text.length > PREVIEW && <button data-testid="note-version-view" aria-expanded={shown} onClick={() => setOpen(shown ? undefined : v.id)} className="workspace-button">{shown ? l.hide : l.view}</button>}
                  <button data-testid="note-version-restore" disabled={busy !== undefined} onClick={() => void restore(v)} className="workspace-button">{busy === v.id ? l.restoring : l.restore}</button>
                </div>
              </li>
            })}
          </ul>}
        {said && (said.error
          ? <InlineError testId="note-versions-error" className="inline-error-in-dialog"><span>{said.text}</span></InlineError>
          : <p data-testid="note-versions-said" role="status" className="text-sm text-muted">{said.text}</p>)}
      </div>
      <div className="modal-actions">
        <ModalClose data-testid="note-versions-close" data-dialog-cancel disabled={busy !== undefined} className="workspace-button">{l.close}</ModalClose>
      </div>
    </Modal>
  )
}
