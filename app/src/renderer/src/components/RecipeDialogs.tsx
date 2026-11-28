import { useMemo, useState } from 'react'
import type { MeetingWorkflow } from '../../../shared/meetingWorkflows'
import { workflowLabels, workflowName } from '../workflowLabels'
import { recipeLabels } from '../recipeLabels'
import { Modal, ModalClose } from './Modal'
import { InlineError } from './InlineError'
import { RecipeEditorDialog } from './RecipeForm'
import { AskSymbol, type AskSymbolName } from './ui/ask-symbols'

const fold = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase()

/** The cover of a recipe: colours and a symbol from the kit, chosen by the recipe, never an image */
const tones = ['primary', 'tertiary', 'secondary', 'success', 'info', 'warning'] as const
const symbols: Record<string, AskSymbolName> = {
  figma: 'checklist', whatsapp: 'chat', 'extract-briefing': 'summarize', adjustments: 'edit', decisions: 'task_alt', tasks: 'checklist',
  'scope-changes': 'trending_up', 'followup-email': 'mail', ticket: 'receipt_long', 'client-materials': 'folder', 'delivery-checklist': 'fact_check',
  'client-week': 'calendar_month', 'open-items': 'lightbulb',
}
export function recipeCover(item: MeetingWorkflow): { tone: typeof tones[number]; symbol: AskSymbolName } {
  let hash = 0
  for (const ch of item.id) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0
  return { tone: tones[hash % tones.length], symbol: symbols[item.id] ?? (item.kind === 'template' ? 'description' : item.scope === 'multiple' ? 'forum' : 'wand_stars') }
}
export function RecipeCover({ item, size = 'card' }: { item: MeetingWorkflow; size?: 'card' | 'tile' | 'dialog' }) {
  const cover = recipeCover(item)
  return <span className={`recipe-cover recipe-cover-${size}`} data-tone={cover.tone} aria-hidden="true">
    <span className="recipe-cover-shape" /><AskSymbol name={cover.symbol} size={size === 'tile' ? 20 : size === 'dialog' ? 32 : 36} />
  </span>
}
export const scopeText = (item: MeetingWorkflow) => item.scope === 'multiple' ? recipeLabels().several : recipeLabels().one

/** One recipe in a dialog: what it does, where it runs, the prompt, and Run / Edit / Duplicate */
export function RecipeDetailDialog({ item, busy, onRun, onEdit, onDuplicate, onRemove, onClose }: {
  item: MeetingWorkflow; busy: boolean
  onRun: () => void; onEdit: () => void; onDuplicate: () => void; onRemove: () => void; onClose: () => void
}) {
  const words = recipeLabels(), label = workflowLabels()
  const [confirm, setConfirm] = useState(false)
  const name = workflowName(item)
  return <Modal title={name} testId="recipe-detail" onCancel={onClose} busy={busy}>
    <div className="recipe-detail">
      <div className="recipe-detail-head">
        <RecipeCover item={item} size="dialog" />
        <div className="recipe-detail-meta">
          <p className="recipe-detail-desc">{item.description || label.generate}</p>
          <p className="recipe-detail-tags">
            <span className="recipe-badge">{scopeText(item)}</span>
            <span className="recipe-badge recipe-badge-quiet">{item.builtIn ? (item.customized ? words.edited : words.builtIn) : words.custom}</span>
          </p>
        </div>
      </div>
      <div className="recipe-field">
        <span className="recipe-detail-label">{words.prompt}</span>
        <div className="recipe-detail-prompt" data-testid="recipe-detail-prompt">{item.instruction}</div>
      </div>
      {item.scope === 'meeting' && <p className="recipe-help"><AskSymbol name="info" size={14} />{words.onlyInNote}</p>}
      {confirm && <div className="recipe-lib-confirm" role="alert">
        <p>{item.builtIn ? words.confirmReset : words.confirmDelete}</p>
        <button type="button" className="recipe-btn recipe-btn-small" disabled={busy} onClick={onRemove}>{item.builtIn ? words.restore : words.remove}</button>
        <button type="button" className="recipe-btn recipe-btn-small" disabled={busy} onClick={() => setConfirm(false)}>{words.cancel}</button>
      </div>}
      <div className="recipe-form-foot">
        <span className="recipe-foot-left">
          <ModalClose data-dialog-cancel className="recipe-btn" disabled={busy}>{words.close}</ModalClose>
          {item.customized && !confirm && <button type="button" className="recipe-btn recipe-btn-text" disabled={busy} onClick={() => setConfirm(true)}>{item.builtIn ? words.restore : words.remove}</button>}
        </span>
        <span className="recipe-foot-right">
          <button type="button" className="recipe-btn" disabled={busy} onClick={onDuplicate}><AskSymbol name="content_copy" size={16} />{words.duplicate}</button>
          <button type="button" className="recipe-btn" disabled={busy} onClick={onEdit}><AskSymbol name="edit" size={16} />{words.edit}</button>
          {item.scope === 'multiple' && <button type="button" data-testid="recipe-detail-run" className="recipe-btn recipe-btn-primary" disabled={busy} onClick={onRun}>
            <AskSymbol name="play_arrow" size={16} />{words.run}</button>}
        </span>
      </div>
    </div>
  </Modal>
}

const categoryOf = (item: MeetingWorkflow): 'client' | 'delivery' | 'mine' | 'other' =>
  !item.builtIn ? 'mine' : ['briefing', 'client-meeting', 'kickoff'].includes(item.id) ? 'client' : ['delivery', 'layout-review'].includes(item.id) ? 'delivery' : 'other'

/** "Modelos de nota": the list by category on the left, the chosen template on the right (Granola print 32) */
export function TemplatesDialog({ workflows, failed, retry, onChange, onClose }: {
  workflows?: MeetingWorkflow[]; failed: boolean; retry: () => void; onChange: () => Promise<void>; onClose: () => void
}) {
  const words = recipeLabels()
  const templates = useMemo(() => (workflows ?? []).filter(item => item.kind === 'template'), [workflows])
  const [query, setQuery] = useState('')
  const [selected, setSelected] = useState<string>()
  const [editing, setEditing] = useState<MeetingWorkflow | 'new'>()
  const [confirm, setConfirm] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(false)
  const q = fold(query.trim())
  const shown = q ? templates.filter(item => fold(workflowName(item)).includes(q)) : templates
  const current = templates.find(item => item.id === selected) ?? shown[0]
  const groups = (['client', 'delivery', 'mine', 'other'] as const).map(key => ({
    key, title: key === 'client' ? words.catClient : key === 'delivery' ? words.catDelivery : key === 'mine' ? words.catMine : words.catOther,
    items: shown.filter(item => categoryOf(item) === key),
  })).filter(group => group.items.length)
  const remove = async (item: MeetingWorkflow) => {
    if (busy) return
    setBusy(true); setError(false)
    try {
      if (!await window.yogurt.workflows.remove(item.id)) throw new Error()
      setConfirm(false); if (!item.builtIn) setSelected(undefined)
      await onChange()
    } catch { setError(true) } finally { setBusy(false) }
  }
  if (editing) return <RecipeEditorDialog item={editing} kind="template" onClose={() => setEditing(undefined)}
    onSaved={async () => { setEditing(undefined); await onChange() }} />
  return <Modal title={words.templatesTitle} testId="note-templates" onCancel={onClose} busy={busy}>
    <div className="templates">
      <aside className="templates-list">
        <button type="button" className="templates-new" disabled={!workflows} onClick={() => setEditing('new')}>
          <span className="templates-new-icon"><AskSymbol name="add" size={18} /></span>{words.newTemplateButton}
        </button>
        <label className="recipe-search">
          <AskSymbol name="search" size={16} />
          <input type="search" value={query} onChange={e => setQuery(e.target.value)} placeholder={words.searchTemplates} aria-label={words.searchTemplates} maxLength={120} />
        </label>
        <div className="templates-scroll">
          {failed && <InlineError testId="templates-read-error" retry={retry}><span>{words.loadFailed}</span></InlineError>}
          {!workflows && !failed && <p role="status" className="recipe-help">…</p>}
          {workflows && !shown.length && <p className="recipe-help" role="status">{words.templateEmpty}</p>}
          {groups.map(group => <section key={group.key}>
            <h3>{group.title}</h3>
            <ul>{group.items.map(item => <li key={item.id}>
              <button type="button" className="templates-item" data-testid={`template-${item.id}`} aria-current={current?.id === item.id || undefined}
                onClick={() => { setSelected(item.id); setConfirm(false); setError(false) }}>
                <RecipeCover item={item} size="tile" />
                <span><strong>{workflowName(item)}</strong><small>{item.builtIn ? words.builtIn : words.custom}</small></span>
              </button>
            </li>)}</ul>
          </section>)}
        </div>
      </aside>
      <section className="templates-detail" data-testid="template-detail" aria-live="polite">
        {current ? <>
          <header>
            <RecipeCover item={current} size="dialog" />
            <div>
              <h3>{workflowName(current)}</h3>
              <p><span className="recipe-badge">{current.builtIn ? words.builtIn : words.custom}</span>{current.builtIn && !current.customized && <span className="recipe-detail-view"><AskSymbol name="lock" size={13} />{words.viewDefault}</span>}</p>
            </div>
            <div className="templates-actions">
              <button type="button" className="recipe-btn" disabled={busy} onClick={() => setEditing(current)}><AskSymbol name="edit" size={16} />{words.edit}</button>
              {current.customized && !confirm && <button type="button" className="recipe-btn" disabled={busy} onClick={() => setConfirm(true)}>{current.builtIn ? words.restore : words.remove}</button>}
            </div>
          </header>
          {confirm && <div className="recipe-lib-confirm" role="alert">
            <p>{current.builtIn ? words.confirmReset : words.confirmDelete}</p>
            <button type="button" className="recipe-btn recipe-btn-small" disabled={busy} onClick={() => void remove(current)}>{current.builtIn ? words.restore : words.remove}</button>
            <button type="button" className="recipe-btn recipe-btn-small" disabled={busy} onClick={() => setConfirm(false)}>{words.cancel}</button>
          </div>}
          {error && <InlineError testId="workflow-save-error">{words.saveFailed}</InlineError>}
          <h4>{words.templateAbout}</h4>
          <div className="recipe-detail-prompt">{current.instruction}</div>
          <p className="recipe-help"><AskSymbol name="info" size={14} />{words.usedIn}</p>
        </> : <p className="recipe-help">{words.templateEmpty}</p>}
      </section>
      <ModalClose data-dialog-cancel className="templates-close" aria-label={words.close}><AskSymbol name="close" size={18} /></ModalClose>
    </div>
  </Modal>
}
