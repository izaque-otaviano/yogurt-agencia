import { useRef, useState, type ReactNode } from 'react'
import type { AgencyDraftResult } from '../../../shared/agencyDraft'
import { recipeQuestion, type MeetingWorkflow } from '../../../shared/meetingWorkflows'
import { t } from '../../../shared/i18n'
import { workflowLabels, workflowName } from '../workflowLabels'
import { WorkflowLibrary } from './WorkflowLibrary'
import { Modal, ModalClose } from './Modal'
import { Menu } from '@base-ui/react/menu'
import { ChevronDown } from './Icons'
import { draftSendKinds, type DraftSendKind } from '../../../shared/draftSend'
import { flowLabels } from '../flowLabels'

export function AgencyDraftActions({ id, disabled, showShortcuts, beforeUse, workflows, failed, reload, onAsk, children, lead }: {
  id: string; disabled: boolean; showShortcuts: boolean; beforeUse: () => Promise<boolean>
  workflows?: MeetingWorkflow[]; failed: boolean; reload: () => Promise<void>
  /** a recipe across meetings: asked in Ask (this note's folder, else all meetings), with sources */
  onAsk?: (question: string) => void
  children?: ReactNode
  /** first in the row (the call link) */
  lead?: ReactNode
}) {
  const [action, setAction] = useState<MeetingWorkflow>()
  const [manage, setManage] = useState(false)
  const [result, setResult] = useState<AgencyDraftResult>()
  const [draft, setDraft] = useState('')
  const [copyStatus, setCopyStatus] = useState<'copied' | 'failed'>()
  const [sendStatus, setSendStatus] = useState<'opening' | 'opened' | 'cut' | 'failed'>()
  const trigger = useRef<HTMLButtonElement>(null)
  const menuTrigger = useRef<HTMLButtonElement>(null)
  const order = ['figma', 'whatsapp']
  const recipes = (workflows ?? []).filter(item => item.kind === 'action')
    .sort((a, b) => (order.indexOf(a.id) + 1 || 99) - (order.indexOf(b.id) + 1 || 99))
  const actions = recipes.filter(item => item.scope === 'meeting')
  const across = onAsk ? recipes.filter(item => item.scope === 'multiple') : []
  const busy = !!action && !result
  // Goma: the follow-up e-mail and the WhatsApp message open, as drafts, in the person's own app (main builds the link)
  const send = async (kind: DraftSendKind) => {
    if (!draft.trim() || sendStatus === 'opening') return
    setSendStatus('opening')
    try {
      const opened = await window.yogurt.notes.openDraft({ kind, meetingId: id, text: draft })
      if (!opened.ok) { setSendStatus('failed'); return }
      // a link holds only so much: the rest is on the clipboard, so nothing written is lost
      if (opened.truncated) await navigator.clipboard.writeText(draft).catch(() => {})
      setSendStatus(opened.truncated ? 'cut' : 'opened')
    } catch { setSendStatus('failed') }
  }

  const generate = async (next: MeetingWorkflow) => {
    if (next.scope === 'multiple') { setManage(false); onAsk?.(recipeQuestion(next)); return }
    setManage(false); setAction(next); setResult(undefined); setDraft(''); setCopyStatus(undefined); setSendStatus(undefined)
    try {
      const nextResult = await beforeUse() ? await window.yogurt.notes.agencyDraft(id, next.id) : { error: 'failed' as const }
      if ('text' in nextResult) setDraft(nextResult.text)
      setResult(nextResult)
    } catch {
      setResult({ error: 'failed' })
    }
  }

  return <>
    <div className="note-dock-chips" data-testid="note-dock-chips">
      {lead}
      {children}
      {/* the first recipe as a direct chip, like Granola's; the menu has all of them */}
      {showShortcuts && actions.slice(0, 1).map(item => (
        <button key={item.id} type="button" data-testid={`agency-chip-${item.id}`} className="workspace-button" disabled={disabled}
          onClick={() => { trigger.current = menuTrigger.current; void generate(item) }}>{workflowName(item)}</button>
      ))}
      {/* One menu for every text the meeting can turn into: Figma and WhatsApp first, then the agency's other actions */}
      <Menu.Root modal={false} onOpenChange={open => { if (open) void reload() }}>
        <Menu.Trigger ref={menuTrigger} data-testid="agency-generate" className="workspace-button">
          {workflowLabels().generate}<ChevronDown size={13} aria-hidden="true" />
        </Menu.Trigger>
        <Menu.Portal>
          <Menu.Positioner side="bottom" align="start" sideOffset={6} className="ask-menu-positioner">
            <Menu.Popup className="menu-entry ask-actions-menu" aria-label={workflowLabels().generate} onKeyDown={e => { if (e.key === 'Escape') e.stopPropagation() }}>
              {showShortcuts && actions.map(item => (
                <Menu.Item key={item.id} data-testid={`agency-generate-${item.id}`} disabled={disabled}
                  onClick={() => { trigger.current = menuTrigger.current; void generate(item) }}>{workflowName(item)}</Menu.Item>
              ))}
              {showShortcuts && actions.length > 0 && <Menu.Separator className="recording-menu-separator" />}
              {across.length > 0 && <>
                <Menu.Group>
                  <Menu.GroupLabel className="px-2 py-1 text-[11px] font-medium text-muted">{workflowLabels().acrossMeetings}</Menu.GroupLabel>
                  {across.map(item => (
                    <Menu.Item key={item.id} data-testid={`agency-ask-${item.id}`} onClick={() => void generate(item)}>{workflowName(item)}</Menu.Item>
                  ))}
                </Menu.Group>
                <Menu.Separator className="recording-menu-separator" />
              </>}
              <Menu.Item data-testid="agency-manage" onClick={() => { trigger.current = menuTrigger.current; setManage(true); void reload() }}>
                {workflowLabels().manageMore}
              </Menu.Item>
            </Menu.Popup>
          </Menu.Positioner>
        </Menu.Portal>
      </Menu.Root>
    </div>
    {manage && <WorkflowLibrary workflows={workflows} meetingId={id} failed={failed} retry={() => void reload()} runDisabled={disabled}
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
            onChange={(e) => { setDraft(e.target.value); setCopyStatus(undefined); setSendStatus(undefined) }}
            className="w-full resize-y rounded-lg border border-line bg-[var(--control)] p-2.5 text-sm leading-relaxed" />
          <button type="button" className="modal-button primary" disabled={!draft.trim()} onClick={async () => {
            try { await navigator.clipboard.writeText(draft); setCopyStatus('copied') }
            catch { setCopyStatus('failed') }
          }}>{t('Copy')}</button>
          {copyStatus && <p role="status" className={copyStatus === 'failed' ? 'text-xs text-danger' : 'text-xs text-muted'}>
            {copyStatus === 'failed' ? t("Goma couldn't copy.") : t('Copied')}
          </p>}
          {draftSendKinds(action.id).length > 0 && <div className="draft-send" data-testid="draft-send">
            <div className="draft-send-buttons">
              {draftSendKinds(action.id).map(kind => <button key={kind} type="button" data-testid={`draft-send-${kind}`} className="workspace-button"
                disabled={!draft.trim() || sendStatus === 'opening'} onClick={() => void send(kind)}>{flowLabels()[kind]}</button>)}
            </div>
            <p role="status" data-testid="draft-send-status" className={sendStatus === 'failed' ? 'text-xs text-danger' : 'text-xs text-muted'}>
              {sendStatus === 'opening' ? flowLabels().opening : sendStatus === 'opened' ? flowLabels().opened : sendStatus === 'cut' ? flowLabels().cut
                : sendStatus === 'failed' ? flowLabels().openFailed : flowLabels().sendHint}
            </p>
          </div>}
        </>}
        {!busy && <ModalClose data-dialog-cancel className="workspace-button">{t('Close')}</ModalClose>}
      </div>
    </Modal>}
  </>
}
