import { useState } from 'react'
import type { MeetingWorkflow, WorkflowKind } from '../../../shared/meetingWorkflows'
import { t } from '../../../shared/i18n'
import { workflowLabels, workflowName } from '../workflowLabels'
import { recipeLabels } from '../recipeLabels'
import { Modal, ModalClose } from './Modal'
import { InlineError } from './InlineError'
import { RecipeEditorDialog } from './RecipeForm'
import { AskSymbol } from './ui/ask-symbols'

export { recipeTestError } from './RecipeForm'

/** The list of recipes and summary templates opened from a note ("Modelos e receitas…"); creating and editing use the same dialog as the Recipes page */
export function WorkflowLibrary({ workflows, failed, retry, runDisabled, meetingId, onRun, onChange, onClose }: {
  workflows?: MeetingWorkflow[]; failed: boolean; retry: () => void; runDisabled: boolean
  /** the note it was opened from: "Testar receita" runs on it */
  meetingId?: string
  onRun: (item: MeetingWorkflow) => void; onChange: () => Promise<void>; onClose: () => void
}) {
  const label = workflowLabels(), words = recipeLabels()
  const [kind, setKind] = useState<WorkflowKind>('action')
  const [editing, setEditing] = useState<MeetingWorkflow | 'new'>()
  const [confirm, setConfirm] = useState<MeetingWorkflow>()
  const [error, setError] = useState(false)
  const [busy, setBusy] = useState(false)
  const newLabel = kind === 'template' ? label.createTemplate : label.createAction
  const remove = async (item: MeetingWorkflow) => {
    if (busy) return
    setBusy(true); setError(false)
    try {
      if (!await window.yogurt.workflows.remove(item.id)) throw new Error()
      setConfirm(undefined)
      await onChange()
    } catch { setError(true) } finally { setBusy(false) }
  }
  const chooseKind = (next: WorkflowKind) => { setKind(next); setConfirm(undefined); setError(false) }

  if (editing) return <RecipeEditorDialog item={editing} kind={kind} meetingId={meetingId} onClose={() => setEditing(undefined)}
    onSaved={async () => { setEditing(undefined); await onChange() }} />

  return <Modal title={label.manage} testId="workflow-library" onCancel={onClose} busy={busy}>
    <div className="recipe-lib">
      <div className="recipe-lib-tabs" role="group" aria-label={label.manage}>
        <button type="button" aria-pressed={kind === 'action'} disabled={busy} className="recipe-chip-button" onClick={() => chooseKind('action')}>{label.actions}</button>
        <button type="button" aria-pressed={kind === 'template'} disabled={busy} className="recipe-chip-button" onClick={() => chooseKind('template')}>{label.templates}</button>
      </div>
      {failed && <InlineError testId="workflow-read-error" retry={retry} />}
      {!workflows && !failed && <p role="status" className="recipe-help">{t('Preparing…')}</p>}
      {workflows && <ul className="recipe-lib-list">
        {workflows.filter(item => item.kind === kind).map(item => <li key={item.id} data-testid={`workflow-${item.id}`}>
          <div className="recipe-lib-row">
            <span className="recipe-lib-text">
              <span className="recipe-lib-name">{workflowName(item)}
                {item.kind === 'action' && item.scope === 'multiple' && <span className="recipe-badge">{label.acrossMeetings}</span>}
              </span>
              {item.description && <span className="recipe-lib-desc">{item.description}</span>}
            </span>
            <span className="recipe-lib-actions">
              {item.kind === 'action' && <button type="button" disabled={busy || (item.scope === 'meeting' && runDisabled)} className="recipe-btn recipe-btn-small"
                aria-label={`${label.run} · ${workflowName(item)}`} onClick={() => onRun(item)}>{label.run}</button>}
              <button type="button" disabled={busy} className="recipe-btn recipe-btn-small"
                aria-label={`${t('Edit')} · ${workflowName(item)}`} onClick={() => { setConfirm(undefined); setError(false); setEditing(item) }}>{t('Edit')}</button>
              {item.customized && confirm?.id !== item.id && <button type="button" disabled={busy} className="recipe-btn recipe-btn-small"
                aria-label={`${item.builtIn ? label.reset : t('Delete')} · ${workflowName(item)}`}
                onClick={() => { setConfirm(item); setError(false) }}>{item.builtIn ? label.reset : t('Delete')}</button>}
            </span>
          </div>
          {confirm?.id === item.id && <div className="recipe-lib-confirm">
            <p>{item.builtIn ? label.resetConfirm : label.deleteConfirm}</p>
            <button type="button" disabled={busy} className="recipe-btn recipe-btn-small" onClick={() => void remove(item)}>{item.builtIn ? label.reset : t('Delete')}</button>
            <button type="button" disabled={busy} className="recipe-btn recipe-btn-small" onClick={() => { setConfirm(undefined); setError(false) }}>{words.cancel}</button>
          </div>}
        </li>)}
      </ul>}
      {error && <InlineError testId="workflow-save-error">{words.saveFailed}</InlineError>}
      <div className="recipe-lib-foot">
        <ModalClose data-dialog-cancel className="recipe-btn">{t('Close')}</ModalClose>
        <button type="button" disabled={busy || !workflows} className="recipe-btn recipe-btn-primary" onClick={() => { setConfirm(undefined); setEditing('new') }}>
          <AskSymbol name="add" size={16} />{newLabel}
        </button>
      </div>
    </div>
  </Modal>
}
