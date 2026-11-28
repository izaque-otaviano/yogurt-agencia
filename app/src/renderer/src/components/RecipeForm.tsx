import { useState } from 'react'
import { WORKFLOW_DESCRIPTION_MAX, WORKFLOW_NAME_MAX, WORKFLOW_PROMPT_MAX, workflowInput, type MeetingWorkflow, type RecipeScope, type WorkflowKind } from '../../../shared/meetingWorkflows'
import type { RecipeTestResult } from '../../../shared/types'
import { workflowLabels, workflowName } from '../workflowLabels'
import { recipeLabels } from '../recipeLabels'
import { Modal, ModalClose } from './Modal'
import { InlineError } from './InlineError'
import { AskSymbol } from './ui/ask-symbols'

/** What a failed "Testar receita" says */
export function recipeTestError(error: Extract<RecipeTestResult, { error: string }>['error']): string {
  const label = workflowLabels()
  return error === 'no-meeting' ? label.testNoMeeting : error === 'recording' ? label.testRecording
    : error === 'unavailable' ? label.testUnavailable : label.testFailed
}

/** "Feita para": one meeting, or several (through Ask), as two cards */
function ScopePicker({ value, disabled, onChange }: { value: RecipeScope; disabled: boolean; onChange: (scope: RecipeScope) => void }) {
  const label = workflowLabels(), words = recipeLabels()
  const card = (scope: RecipeScope, icon: 'description' | 'forum', title: string, hint: string) => {
    const on = value === scope
    return <label key={scope} data-testid={`recipe-scope-${scope}`} className="recipe-scope-card" data-on={on || undefined}>
      <input type="radio" name="recipe-scope" value={scope} checked={on} disabled={disabled} onChange={() => onChange(scope)} />
      <span className="recipe-scope-title"><AskSymbol name={icon} size={18} />{title}</span>
      <span className="recipe-scope-hint">{hint}</span>
    </label>
  }
  return <fieldset className="recipe-field">
    <legend>{words.madeFor}</legend>
    <div className="recipe-scope-grid">
      {card('meeting', 'description', label.scopeMeeting, label.scopeMeetingHint)}
      {card('multiple', 'forum', label.scopeMultiple, label.scopeMultipleHint)}
    </div>
  </fieldset>
}

/**
 * The create / edit dialog for a recipe or a summary template (Granola print 16): name, "Feita para" cards, prompt with
 * "Testar receita" inside it, and a footer with Cancel and Save.
 */
export function RecipeEditorDialog({ item, kind, meetingId, onSaved, onClose }: {
  /** a saved item to edit, or 'new' */
  item: MeetingWorkflow | 'new'; kind: WorkflowKind
  /** the note it was opened from: "Testar receita" runs on it */
  meetingId?: string
  /** after a save that went through; the caller reloads its list */
  onSaved: () => Promise<void> | void; onClose: () => void
}) {
  const label = workflowLabels(), words = recipeLabels()
  const [name, setName] = useState(item === 'new' ? '' : workflowName(item))
  const [description, setDescription] = useState(item === 'new' ? '' : item.description)
  const [scope, setScope] = useState<RecipeScope>(item === 'new' ? 'meeting' : item.scope)
  const [instruction, setInstruction] = useState(item === 'new' ? '' : item.instruction)
  const [error, setError] = useState(false)
  const [busy, setBusy] = useState(false)
  const [testing, setTesting] = useState(false)
  const [tested, setTested] = useState<RecipeTestResult>()
  const form = () => workflowInput({ kind, name, description, scope, instruction })
  const valid = !!form()
  const isAction = kind === 'action'
  const title = item === 'new' ? (isAction ? words.newRecipe : words.newTemplate) : (isAction ? words.editRecipe : words.editTemplate)
  const save = async () => {
    const input = form()
    if (busy || testing || !input) return
    setBusy(true); setError(false)
    try {
      if (!await window.yogurt.workflows.save(input, item === 'new' ? undefined : item.id)) throw new Error()
      await onSaved()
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
  return <Modal title={title} testId="recipe-editor" onCancel={onClose} busy={busy || testing}>
    <form className="recipe-form" onSubmit={e => { e.preventDefault(); void save() }}>
      <div className="recipe-form-body">
        <label className="recipe-field">
          <span>{isAction ? words.recipeName : words.templateName}</span>
          <span className="recipe-input"><AskSymbol name={isAction ? 'wand_stars' : 'description'} size={16} />
            <input data-dialog-focus autoFocus required maxLength={WORKFLOW_NAME_MAX} placeholder={words.namePlaceholder}
              data-testid="recipe-name" value={name} onChange={e => setName(e.target.value)} /></span>
        </label>
        {isAction && <>
          <label className="recipe-field">
            <span>{label.description}</span>
            <input className="recipe-input recipe-input-plain" maxLength={WORKFLOW_DESCRIPTION_MAX} placeholder={label.descriptionHint}
              data-testid="recipe-description" value={description} onChange={e => setDescription(e.target.value)} />
          </label>
          <ScopePicker value={scope} disabled={busy || testing} onChange={next => { setScope(next); setTested(undefined) }} />
        </>}
        <div className="recipe-field">
          <label htmlFor="recipe-prompt-field">{isAction ? label.instruction : words.templatePrompt}</label>
          <div className="recipe-prompt-box">
            <textarea id="recipe-prompt-field" required rows={8} maxLength={WORKFLOW_PROMPT_MAX} placeholder={isAction ? words.promptPlaceholder : undefined}
              data-testid="recipe-prompt" value={instruction} onChange={e => setInstruction(e.target.value)} />
            <div className="recipe-prompt-foot" data-testid={isAction ? 'recipe-test' : undefined}>
              {isAction
                ? <button type="button" data-testid="recipe-test-run" disabled={busy || testing || !valid} className="recipe-chip-button" onClick={() => void test()}>
                  <AskSymbol name="play_arrow" size={16} />{testing ? label.testing : label.test}
                </button> : <span />}
              <span className="recipe-count">{instruction.length}/{WORKFLOW_PROMPT_MAX}</span>
            </div>
          </div>
          <p className="recipe-help"><AskSymbol name="info" size={14} />{isAction ? label.testNote : words.tips}</p>
          {isAction && <>
            {testing && <p role="status" className="recipe-help">{label.testing}</p>}
            {tested && 'error' in tested && <p role="alert" className="recipe-test-error">{recipeTestError(tested.error)}</p>}
            {tested && 'text' in tested && <div className="recipe-test-out">
              <p className="recipe-help">{tested.meeting ? label.testedOn.replace('{title}', tested.meeting) : label.testedAcross}</p>
              <div data-testid="recipe-test-result" className="recipe-test-text">{tested.text}</div>
              {!!tested.sources?.length && <p className="recipe-help">{label.sources}: {[...new Set(tested.sources.map(s => s.title))].join(' · ')}</p>}
            </div>}
          </>}
        </div>
        {error && <InlineError testId="workflow-save-error">{words.saveFailed}</InlineError>}
      </div>
      <div className="recipe-form-foot">
        <ModalClose data-dialog-cancel type="button" disabled={busy} className="recipe-btn">{words.cancel}</ModalClose>
        <button type="submit" disabled={busy || testing || !valid} className="recipe-btn recipe-btn-primary">{busy ? words.saving : words.save}</button>
      </div>
    </form>
  </Modal>
}
