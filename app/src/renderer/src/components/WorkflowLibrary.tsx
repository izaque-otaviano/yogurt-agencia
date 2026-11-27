import { useState } from 'react'
import { WORKFLOW_NAME_MAX, WORKFLOW_PROMPT_MAX, workflowInput, type MeetingWorkflow, type WorkflowKind } from '../../../shared/meetingWorkflows'
import { t } from '../../../shared/i18n'
import { workflowLabels, workflowName } from '../workflowLabels'
import { Modal, ModalClose } from './Modal'
import { InlineError } from './InlineError'

const field = 'w-full rounded-lg border border-line bg-[var(--control)] px-2.5 py-2 text-sm text-ink'
const group = 'grid gap-1 text-xs text-muted'

export function WorkflowLibrary({ workflows, failed, retry, runDisabled, onRun, onChange, onClose }: {
  workflows?: MeetingWorkflow[]; failed: boolean; retry: () => void; runDisabled: boolean
  onRun: (item: MeetingWorkflow) => void; onChange: () => Promise<void>; onClose: () => void
}) {
  const label = workflowLabels()
  const [kind, setKind] = useState<WorkflowKind>('action')
  const [editing, setEditing] = useState<MeetingWorkflow | 'new'>()
  const [name, setName] = useState('')
  const [instruction, setInstruction] = useState('')
  const [confirm, setConfirm] = useState<MeetingWorkflow>()
  const [error, setError] = useState(false)
  const [busy, setBusy] = useState(false)
  const newLabel = kind === 'template' ? label.createTemplate : label.createAction
  const begin = (item: MeetingWorkflow | 'new') => {
    setName(item === 'new' ? '' : workflowName(item))
    setInstruction(item === 'new' ? '' : item.instruction)
    setConfirm(undefined); setEditing(item); setError(false)
  }
  const save = async () => {
    const input = workflowInput({ kind, name, instruction })
    if (busy || !input || !editing) return
    setBusy(true); setError(false)
    try {
      if (!await window.yogurt.workflows.save(input, editing === 'new' ? undefined : editing.id)) throw new Error()
      setEditing(undefined)
      await onChange()
    } catch { setError(true) } finally { setBusy(false) }
  }
  const remove = async (item: MeetingWorkflow) => {
    if (busy) return
    setBusy(true); setError(false)
    try {
      if (!await window.yogurt.workflows.remove(item.id)) throw new Error()
      setConfirm(undefined)
      await onChange()
    } catch { setError(true) } finally { setBusy(false) }
  }
  const chooseKind = (next: WorkflowKind) => {
    setKind(next); setConfirm(undefined); setError(false)
  }

  return <Modal title={label.manage} testId="workflow-library" onCancel={onClose} busy={busy}>
    <div className="modal-actions">
      {editing ? <form className="grid gap-3" onSubmit={e => { e.preventDefault(); void save() }}>
        <h3 className="text-sm font-semibold">{editing === 'new' ? newLabel : t('Edit')}</h3>
        <label className={group}>{label.name}<input data-dialog-focus autoFocus required className={field} maxLength={WORKFLOW_NAME_MAX}
          value={name} onChange={e => setName(e.target.value)} /></label>
        <label className={group}>{label.instruction}<textarea required className={`${field} resize-y`} rows={7} maxLength={WORKFLOW_PROMPT_MAX}
          value={instruction} onChange={e => setInstruction(e.target.value)} /></label>
        <button type="submit" disabled={busy || !name.trim() || !instruction.trim()} className="modal-button primary">{busy ? t('Saving…') : t('Save')}</button>
        <button type="button" disabled={busy} className="workspace-button" onClick={() => { setEditing(undefined); setError(false) }}>{t('Cancel')}</button>
      </form> : <>
        <div className="flex flex-wrap gap-2">
          <button type="button" aria-pressed={kind === 'action'} disabled={busy} className="workspace-button" onClick={() => chooseKind('action')}>{label.actions}</button>
          <button type="button" aria-pressed={kind === 'template'} disabled={busy} className="workspace-button" onClick={() => chooseKind('template')}>{label.templates}</button>
        </div>
        {failed && <InlineError testId="workflow-read-error" retry={retry} />}
        {!workflows && !failed && <p role="status" className="text-xs text-muted">{t('Preparing…')}</p>}
        {workflows && <ul className="divide-y divide-[var(--line)] rounded-lg border border-line px-3">
          {workflows.filter(item => item.kind === kind).map(item => <li key={item.id} className="py-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="min-w-0 break-words font-medium">{workflowName(item)}</span>
              <div className="flex flex-wrap gap-2">
                {item.kind === 'action' && <button type="button" disabled={busy || runDisabled} className="workspace-button"
                  aria-label={`${label.run} · ${workflowName(item)}`} onClick={() => onRun(item)}>{label.run}</button>}
                <button type="button" disabled={busy} className="workspace-button"
                  aria-label={`${t('Edit')} · ${workflowName(item)}`} onClick={() => begin(item)}>{t('Edit')}</button>
                {item.customized && confirm?.id !== item.id && <button type="button" disabled={busy} className="workspace-button"
                  aria-label={`${item.builtIn ? label.reset : t('Delete')} · ${workflowName(item)}`}
                  onClick={() => { setConfirm(item); setError(false) }}>{item.builtIn ? label.reset : t('Delete')}</button>}
              </div>
            </div>
            {confirm?.id === item.id && <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
              <p>{item.builtIn ? label.resetConfirm : label.deleteConfirm}</p>
              <button type="button" disabled={busy} className="workspace-button" onClick={() => void remove(item)}>{item.builtIn ? label.reset : t('Delete')}</button>
              <button type="button" disabled={busy} className="workspace-button" onClick={() => { setConfirm(undefined); setError(false) }}>{t('Cancel')}</button>
            </div>}
          </li>)}
        </ul>}
        <button type="button" disabled={busy || !workflows} className="modal-button primary" onClick={() => begin('new')}>{newLabel}</button>
        <ModalClose data-dialog-cancel className="workspace-button">{t('Close')}</ModalClose>
      </>}
      {error && <InlineError testId="workflow-save-error">{t("Couldn't save your changes")}</InlineError>}
    </div>
  </Modal>
}
