import { useState } from 'react'
import { WORKFLOW_DESCRIPTION_MAX, WORKFLOW_NAME_MAX, WORKFLOW_PROMPT_MAX, workflowInput, type MeetingWorkflow, type RecipeScope, type WorkflowKind } from '../../../shared/meetingWorkflows'
import type { RecipeTestResult } from '../../../shared/types'
import { t } from '../../../shared/i18n'
import { workflowLabels, workflowName } from '../workflowLabels'
import { Modal, ModalClose } from './Modal'
import { InlineError } from './InlineError'

const field = 'w-full rounded-lg border border-line bg-[var(--control)] px-2.5 py-2 text-sm text-ink'
const group = 'grid gap-1 text-xs text-muted'

/** What a failed "Testar receita" says */
export function recipeTestError(error: Extract<RecipeTestResult, { error: string }>['error']): string {
  const label = workflowLabels()
  return error === 'no-meeting' ? label.testNoMeeting : error === 'recording' ? label.testRecording
    : error === 'unavailable' ? label.testUnavailable : label.testFailed
}

/** The two scope cards: one meeting, or several (through Ask) */
function ScopePicker({ value, disabled, onChange }: { value: RecipeScope; disabled: boolean; onChange: (scope: RecipeScope) => void }) {
  const label = workflowLabels()
  const card = (scope: RecipeScope, title: string, hint: string) => {
    const on = value === scope
    return <label key={scope} data-testid={`recipe-scope-${scope}`}
      className={`grid cursor-pointer gap-0.5 rounded-xl border p-3 text-start transition-colors ${on ? 'border-[var(--primary)] bg-[var(--accent-soft)]' : 'border-line bg-[var(--control)] hover:bg-[var(--control-hover)]'}`}>
      <span className="flex items-center gap-2 text-sm font-semibold text-ink">
        <input type="radio" name="recipe-scope" value={scope} checked={on} disabled={disabled} onChange={() => onChange(scope)} className="accent-[var(--primary)]" />
        {title}
      </span>
      <span className="text-xs leading-snug text-muted">{hint}</span>
    </label>
  }
  return <fieldset className="grid gap-1 text-xs text-muted">
    <legend className="mb-1">{label.scope}</legend>
    <div className="grid gap-2 sm:grid-cols-2">
      {card('meeting', label.scopeMeeting, label.scopeMeetingHint)}
      {card('multiple', label.scopeMultiple, label.scopeMultipleHint)}
    </div>
  </fieldset>
}

export function WorkflowLibrary({ workflows, failed, retry, runDisabled, meetingId, onRun, onChange, onClose }: {
  workflows?: MeetingWorkflow[]; failed: boolean; retry: () => void; runDisabled: boolean
  /** the note it was opened from: "Testar receita" runs on it */
  meetingId?: string
  onRun: (item: MeetingWorkflow) => void; onChange: () => Promise<void>; onClose: () => void
}) {
  const label = workflowLabels()
  const [kind, setKind] = useState<WorkflowKind>('action')
  const [editing, setEditing] = useState<MeetingWorkflow | 'new'>()
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [scope, setScope] = useState<RecipeScope>('meeting')
  const [instruction, setInstruction] = useState('')
  const [confirm, setConfirm] = useState<MeetingWorkflow>()
  const [error, setError] = useState(false)
  const [busy, setBusy] = useState(false)
  const [testing, setTesting] = useState(false)
  const [tested, setTested] = useState<RecipeTestResult>()
  const newLabel = kind === 'template' ? label.createTemplate : label.createAction
  const begin = (item: MeetingWorkflow | 'new') => {
    setName(item === 'new' ? '' : workflowName(item))
    setDescription(item === 'new' ? '' : item.description)
    setScope(item === 'new' ? 'meeting' : item.scope)
    setInstruction(item === 'new' ? '' : item.instruction)
    setConfirm(undefined); setEditing(item); setError(false); setTested(undefined)
  }
  const form = () => workflowInput({ kind, name, description, scope, instruction })
  const save = async () => {
    const input = form()
    if (busy || testing || !input || !editing) return
    setBusy(true); setError(false)
    try {
      if (!await window.yogurt.workflows.save(input, editing === 'new' ? undefined : editing.id)) throw new Error()
      setEditing(undefined); setTested(undefined)
      await onChange()
    } catch { setError(true) } finally { setBusy(false) }
  }
  // a preview of what the form would give now, saved or not; nothing is kept
  const test = async () => {
    const input = form()
    if (busy || testing || !input) return
    setTesting(true); setTested(undefined)
    try { setTested(await window.yogurt.workflows.test(input, meetingId)) }
    catch { setTested({ error: 'failed' }) }
    finally { setTesting(false) }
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
  const valid = !!form()

  return <Modal title={label.manage} testId="workflow-library" onCancel={onClose} busy={busy || testing}>
    <div className="modal-actions">
      {editing ? <form className="grid gap-3" onSubmit={e => { e.preventDefault(); void save() }}>
        <h3 className="text-sm font-semibold">{editing === 'new' ? newLabel : t('Edit')}</h3>
        <label className={group}>{label.name}<input data-dialog-focus autoFocus required className={field} maxLength={WORKFLOW_NAME_MAX}
          data-testid="recipe-name" value={name} onChange={e => setName(e.target.value)} /></label>
        {kind === 'action' && <>
          <label className={group}>{label.description}<input className={field} maxLength={WORKFLOW_DESCRIPTION_MAX} placeholder={label.descriptionHint}
            data-testid="recipe-description" value={description} onChange={e => setDescription(e.target.value)} /></label>
          <ScopePicker value={scope} disabled={busy || testing} onChange={next => { setScope(next); setTested(undefined) }} />
        </>}
        <label className={group}>{label.instruction}<textarea required className={`${field} resize-y`} rows={7} maxLength={WORKFLOW_PROMPT_MAX}
          data-testid="recipe-prompt" value={instruction} onChange={e => setInstruction(e.target.value)} />
          <span className="text-end tabular-nums">{instruction.length}/{WORKFLOW_PROMPT_MAX}</span></label>
        {kind === 'action' && <div className="grid gap-2 rounded-xl border border-line p-3" data-testid="recipe-test">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-muted">{label.testNote}</p>
            <button type="button" data-testid="recipe-test-run" disabled={busy || testing || !valid} className="workspace-button" onClick={() => void test()}>
              {testing ? label.testing : label.test}
            </button>
          </div>
          {testing && <p role="status" className="text-xs text-muted">{t('Preparing…')}</p>}
          {tested && 'error' in tested && <p role="alert" className="text-xs text-danger">{recipeTestError(tested.error)}</p>}
          {tested && 'text' in tested && <>
            <p className="text-xs text-muted">{tested.meeting ? label.testedOn.replace('{title}', tested.meeting) : label.testedAcross}</p>
            <div data-testid="recipe-test-result" className="max-h-64 overflow-y-auto whitespace-pre-wrap rounded-lg bg-[var(--control)] p-2.5 text-sm leading-relaxed text-ink">{tested.text}</div>
            {!!tested.sources?.length && <p className="text-xs text-muted">{label.sources}: {[...new Set(tested.sources.map(s => s.title))].join(' · ')}</p>}
          </>}
        </div>}
        <button type="submit" disabled={busy || testing || !valid} className="modal-button primary">{busy ? t('Saving…') : t('Save')}</button>
        <button type="button" disabled={busy} className="workspace-button" onClick={() => { setEditing(undefined); setError(false); setTested(undefined) }}>{t('Cancel')}</button>
      </form> : <>
        <div className="flex flex-wrap gap-2">
          <button type="button" aria-pressed={kind === 'action'} disabled={busy} className="workspace-button" onClick={() => chooseKind('action')}>{label.actions}</button>
          <button type="button" aria-pressed={kind === 'template'} disabled={busy} className="workspace-button" onClick={() => chooseKind('template')}>{label.templates}</button>
        </div>
        {failed && <InlineError testId="workflow-read-error" retry={retry} />}
        {!workflows && !failed && <p role="status" className="text-xs text-muted">{t('Preparing…')}</p>}
        {workflows && <ul className="divide-y divide-[var(--line)] rounded-lg border border-line px-3">
          {workflows.filter(item => item.kind === kind).map(item => <li key={item.id} className="py-3" data-testid={`workflow-${item.id}`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="grid min-w-0 gap-0.5">
                <span className="flex flex-wrap items-center gap-2 break-words font-medium">{workflowName(item)}
                  {item.kind === 'action' && item.scope === 'multiple' && <span className="rounded-full bg-[var(--accent-soft)] px-2 py-0.5 text-[11px] font-medium text-ink">{label.acrossMeetings}</span>}
                </span>
                {item.description && <span className="text-xs text-muted">{item.description}</span>}
              </span>
              <div className="flex flex-wrap gap-2">
                {item.kind === 'action' && <button type="button" disabled={busy || (item.scope === 'meeting' && runDisabled)} className="workspace-button"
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
