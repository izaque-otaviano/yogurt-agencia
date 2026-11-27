import { useLayoutEffect, useState } from 'react'
import { X } from './Icons'
import { REWRITE_NOTE_MAX } from '../../../shared/rewriteNote'
import type { MeetingWorkflow } from '../../../shared/meetingWorkflows'
import { t } from '../../../shared/i18n'
import { workflowLabels, workflowName } from '../workflowLabels'

export function RegenerateForm({ active, edited, disabled, hasSummary, templates = [], onClose, onSubmit }: {
  hasSummary: boolean; active: boolean; edited: boolean; disabled: boolean; templates?: MeetingWorkflow[]
  onClose: () => void; onSubmit: (note: string, templateId?: string) => void
}) {
  const [note, setNote] = useState('')
  const [templateId, setTemplateId] = useState('')
  useLayoutEffect(() => { if (active) { setNote(''); setTemplateId('') } }, [active])
  const action = hasSummary ? t('Regenerate summary') : t('Generate summary')
  const label = workflowLabels()
  const selection = templates.find(item => item.id === templateId)
  return <form onSubmit={(e) => {
    e.preventDefault()
    if (disabled) return
    if (selection) onSubmit(note.trim(), selection.id)
    else onSubmit(note.trim())
  }}>
    <div className="summary-regenerate-heading"><span>{action}</span>
      <button type="button" className="ghost-btn workspace-icon" aria-label={t('Close')} onClick={onClose}><X size={14} aria-hidden="true" /></button>
    </div>
    <input autoFocus data-testid="note-regenerate-input" className="summary-regenerate-input" aria-label={t('Note for the summary')}
      placeholder={t('Add a note, like shorter or in Spanish')} maxLength={REWRITE_NOTE_MAX} value={note}
      onChange={(e) => setNote(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && e.nativeEvent.isComposing) e.preventDefault() }} />
    {!!templates.length && <label className="mt-2 grid gap-1 text-xs text-muted">
      {label.template}
      <select className="summary-regenerate-input" data-testid="note-summary-template" disabled={disabled}
        value={selection?.id ?? ''} onChange={e => setTemplateId(e.target.value)}>
        <option value="">{label.standard}</option>
        {templates.map(item => <option key={item.id} value={item.id}>{workflowName(item)}</option>)}
      </select>
    </label>}
    {edited && <p id="note-rewrite-description" data-testid="note-confirm" className="summary-regenerate-warning">{t('Your edits to the summary will be replaced.')}</p>}
    <div className="summary-regenerate-actions"><button data-testid="note-write-again-confirm" type="submit" disabled={disabled} className="workspace-button primary">{hasSummary ? t('Regenerate') : t('Generate summary')}</button></div>
  </form>
}
