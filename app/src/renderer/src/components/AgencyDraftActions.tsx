import { useRef, useState, type ReactNode } from 'react'
import type { AgencyDraftResult } from '../../../shared/agencyDraft'
import type { MeetingWorkflow } from '../../../shared/meetingWorkflows'
import { t } from '../../../shared/i18n'
import { workflowLabels, workflowName } from '../workflowLabels'
import { WorkflowLibrary } from './WorkflowLibrary'
import { Modal, ModalClose } from './Modal'

export function AgencyDraftActions({ id, disabled, showShortcuts, beforeUse, workflows, failed, reload, children }: {
  id: string; disabled: boolean; showShortcuts: boolean; beforeUse: () => Promise<boolean>
  workflows?: MeetingWorkflow[]; failed: boolean; reload: () => Promise<void>; children?: ReactNode
}) {
  const [action, setAction] = useState<MeetingWorkflow>()
  const [manage, setManage] = useState(false)
  const [result, setResult] = useState<AgencyDraftResult>()
  const [draft, setDraft] = useState('')
  const [copyStatus, setCopyStatus] = useState<'copied' | 'failed'>()
  const trigger = useRef<HTMLButtonElement>(null)
  const busy = !!action && !result

  const generate = async (next: MeetingWorkflow) => {
    setManage(false); setAction(next); setResult(undefined); setDraft(''); setCopyStatus(undefined)
    try {
      const nextResult = await beforeUse() ? await window.yogurt.notes.agencyDraft(id, next.id) : { error: 'failed' as const }
      if ('text' in nextResult) setDraft(nextResult.text)
      setResult(nextResult)
    } catch {
      setResult({ error: 'failed' })
    }
  }

  return <>
    <div className="mt-3 flex flex-wrap gap-2">
      {showShortcuts && workflows?.filter(item => item.id === 'figma' || item.id === 'whatsapp').map(item => (
        <button key={item.id} type="button" className="workspace-button" disabled={disabled}
          onClick={e => { trigger.current = e.currentTarget; void generate(item) }}>
          {workflowName(item)}
        </button>
      ))}
      <button type="button" className="workspace-button" onClick={e => {
        trigger.current = e.currentTarget; setManage(true); void reload()
      }}>{workflowLabels().manage}</button>
      {children}
    </div>
    {manage && <WorkflowLibrary workflows={workflows} failed={failed} retry={() => void reload()} runDisabled={disabled}
      onRun={item => void generate(item)} onChange={reload} onClose={() => {
        setManage(false); trigger.current?.focus({ preventScroll: true })
      }} />}
    {action && <Modal title={workflowName(action)} testId="agency-draft" busy={busy}
      onCancel={() => { setAction(undefined); trigger.current?.focus({ preventScroll: true }) }}>
      <div className="modal-actions">
        {busy && <p role="status" className="text-xs text-muted">{t('Preparing…')}</p>}
        {result && 'error' in result && <>
          <p role="alert" className="text-xs text-danger">
            {result.error === 'recording' ? t('Available after recording') : t("Couldn't load this content.")}
          </p>
          <button type="button" className="modal-button primary" onClick={() => void generate(action)}>{t('Try again')}</button>
        </>}
        {result && 'text' in result && <>
          <textarea value={draft} aria-label={workflowName(action)} rows={8} spellCheck={false}
            onChange={(e) => { setDraft(e.target.value); setCopyStatus(undefined) }}
            className="w-full resize-y rounded-lg border border-line bg-[var(--control)] p-2.5 text-sm leading-relaxed" />
          <button type="button" className="modal-button primary" disabled={!draft.trim()} onClick={async () => {
            try { await navigator.clipboard.writeText(draft); setCopyStatus('copied') }
            catch { setCopyStatus('failed') }
          }}>{t('Copy')}</button>
          {copyStatus && <p role="status" className={copyStatus === 'failed' ? 'text-xs text-danger' : 'text-xs text-muted'}>
            {copyStatus === 'failed' ? t("Yogurt couldn't copy.") : t('Copied')}
          </p>}
        </>}
        {!busy && <ModalClose data-dialog-cancel className="workspace-button">{t('Close')}</ModalClose>}
      </div>
    </Modal>}
  </>
}
