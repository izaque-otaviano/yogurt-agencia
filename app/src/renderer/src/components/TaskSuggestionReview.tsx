import { useEffect, useRef, useState } from 'react'
import type { ReviewedTask, TaskSuggestion, TaskSuggestionView } from '../../../shared/taskSuggestions'
import type { Folder } from '../../../shared/types'
import { language, t } from '../../../shared/i18n'
import { projectLabels, taskTime } from '../projectLabels'
import { InlineError } from './InlineError'
import { Modal, ModalClose } from './Modal'
import { toasts } from './TrashToast'

const labels = {
  en: {
    title: 'Suggested tasks', generating: 'Finding commitments in the transcript…', generate: 'Suggest tasks',
    empty: 'No additional commitments were found.', save: 'Save selected tasks', saved: 'Tasks saved to the project',
    choose: 'Choose the project folder', add: 'Saving will also add this meeting to the selected folder.',
    blank: 'Create a project folder to save tasks.', spoken: 'Deadline mentioned', regenerate: 'Regenerate suggestions',
  },
  'pt-BR': {
    title: 'Sugestões de pendências', generating: 'Buscando compromissos na transcrição…', generate: 'Sugerir pendências',
    empty: 'Nenhum compromisso adicional foi encontrado.', save: 'Salvar pendências selecionadas', saved: 'Pendências salvas no projeto',
    choose: 'Escolha a pasta do projeto', add: 'Ao salvar, a reunião também será adicionada à pasta selecionada.',
    blank: 'Crie uma pasta de projeto para salvar pendências.', spoken: 'Prazo mencionado', regenerate: 'Gerar novas sugestões',
  },
}
const labelFor = () => labels[language() === 'pt-BR' ? 'pt-BR' : 'en']
const field = 'w-full min-w-0 rounded-lg border border-line bg-[var(--control)] px-2.5 py-2 text-sm text-ink'
const control = 'grid min-w-0 gap-1 text-xs text-muted'

export function TaskSuggestionReview({ id, disabled, beforeUse }: {
  id: string; disabled: boolean; beforeUse: () => Promise<boolean>
}) {
  const label = labelFor()
  const [view, setView] = useState<TaskSuggestionView>()
  const [readFailed, setReadFailed] = useState(false)
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  const [requesting, setRequesting] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const trigger = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    let version = 0
    const load = () => {
      const request = ++version
      void window.yogurt.taskSuggestions.get(id).then(value => {
        if (version === request) { setView(value); setReadFailed(false) }
      }, () => { if (version === request) setReadFailed(true) })
    }
    const off = window.yogurt.taskSuggestions.onChange(changed => { if (changed === id) load() })
    load()
    return () => { version++; off() }
  }, [id, attempt])

  const close = () => { setOpen(false); trigger.current?.focus({ preventScroll: true }) }
  const generate = async () => {
    if (requesting) return
    setFailed(false); setRequesting(true)
    try {
      if (!await beforeUse() || !await window.yogurt.taskSuggestions.generate(id)) setFailed(true)
    } catch { setFailed(true) } finally { setRequesting(false) }
  }
  const ready = !!view?.items.length && view.status !== 'working'
  return <>
    <button ref={trigger} type="button" className="workspace-button" aria-haspopup="dialog"
      onClick={() => { setFailed(false); setOpen(true) }}>
      {label.title}{ready ? ` · ${view.items.length}` : ''}
    </button>
    {open && <Modal testId="task-suggestion-review" title={label.title} onCancel={close} busy={busy}>
      <div className="modal-actions">
        {readFailed && <InlineError testId="task-suggestions-read-error" retry={() => setAttempt(n => n + 1)} />}
        {!view && !readFailed && <p role="status" className="text-xs text-muted">{t('Preparing…')}</p>}
        {view?.status === 'working' && <p role="status" className="text-sm text-muted">{label.generating}</p>}
        {(view?.status === 'failed' || failed) && <InlineError testId="task-suggestions-generate-error" />}
        {ready && <ReviewForm key={view.items.map(item => item.key).join(',')} items={view.items} id={id} busy={busy} setBusy={setBusy}
          onSaved={() => { toasts.add({ title: label.saved }); close() }} />}
        {view?.status === 'ready' && !ready && <p className="text-sm text-muted">{label.empty}</p>}
        {view && view.status !== 'working' && <button type="button" className="workspace-button" disabled={disabled || busy || requesting}
          onClick={() => void generate()}>{ready ? label.regenerate : label.generate}</button>}
        <ModalClose type="button" disabled={busy} data-dialog-cancel className="workspace-button">{t('Close')}</ModalClose>
      </div>
    </Modal>}
  </>
}

function ReviewForm({ items, id, busy, setBusy, onSaved }: {
  items: TaskSuggestion[]; id: string; busy: boolean; setBusy: (value: boolean) => void; onSaved: () => void
}) {
  const label = labelFor()
  const task = projectLabels()
  const [folders, setFolders] = useState<Folder[]>()
  const [members, setMembers] = useState<Folder[]>([])
  const [folderId, setFolderId] = useState('')
  const [failed, setFailed] = useState(false)
  const [loadFailed, setLoadFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [reviewed, setReviewed] = useState(() => items.map(item => ({ ...item, checked: false })))
  useEffect(() => {
    let active = true
    void Promise.all([window.yogurt.folders.list(), window.yogurt.folders.of(id)]).then(([all, assigned]) => {
      if (!active) return
      setFolders(all); setMembers(assigned); setLoadFailed(false)
      setFolderId(assigned.length === 1 ? assigned[0].id : '')
    }, () => { if (active) setLoadFailed(true) })
    return () => { active = false }
  }, [id, attempt])
  const edit = (key: string, patch: Partial<ReviewedTask & { checked: boolean }>) => {
    setReviewed(current => current.map(item => item.key === key ? { ...item, ...patch } : item))
  }
  const selected = reviewed.filter(item => item.checked)
  return <form className="grid gap-3" onSubmit={async event => {
    event.preventDefault()
    if (busy || !folderId || !selected.length || selected.some(item => !item.title.trim())) return
    setBusy(true); setFailed(false)
    try {
      const edits = selected.map(({ key, title, owner, due }) => ({ key, title, owner, due }))
      if (!await window.yogurt.taskSuggestions.approve(id, folderId, edits)) throw new Error()
      onSaved()
    } catch { setFailed(true) } finally { setBusy(false) }
  }}>
    {loadFailed && <InlineError testId="task-suggestion-folders-error" retry={() => setAttempt(n => n + 1)} />}
    {folders?.length === 0 && <p className="text-xs text-muted">{label.blank}</p>}
    {!!folders?.length && <label className={control}>{t('Folder')}
      <select className={field} value={folderId} disabled={busy} onChange={event => setFolderId(event.target.value)}>
        <option value="">{label.choose}</option>
        {folders.map(folder => <option key={folder.id} value={folder.id}>{folder.name}</option>)}
      </select>
    </label>}
    {folderId && !members.some(folder => folder.id === folderId) && <p className="text-xs text-muted">{label.add}</p>}
    <ul className="grid gap-2">
      {reviewed.map(item => <li key={item.key} className="grid gap-2 rounded-lg border border-line p-3">
        <label className="flex items-start gap-2 text-sm font-medium">
          <input type="checkbox" className="mt-1" checked={item.checked} disabled={busy}
            onChange={event => edit(item.key, { checked: event.target.checked })} />
          <span className="min-w-0 break-words">{item.title || t('Untitled')}</span>
        </label>
        <blockquote className="break-words border-s-2 border-line ps-2 text-xs text-muted">
          <span className="font-medium">{taskTime(item.atMs)} · </span>{item.excerpt}
        </blockquote>
        {item.checked && <fieldset className="grid gap-2" disabled={busy}>
          <label className={control}>{t('Title')}<input className={field} maxLength={240} value={item.title}
            onChange={event => edit(item.key, { title: event.target.value })} /></label>
          <div className="grid gap-2 sm:grid-cols-2">
            <label className={control}>{task.owner}<input className={field} maxLength={100} value={item.owner}
              onChange={event => edit(item.key, { owner: event.target.value })} /></label>
            <label className={control}>{task.due}<input className={field} type="date" value={item.due}
              onChange={event => edit(item.key, { due: event.target.value })} /></label>
          </div>
          {!!item.deadline && <p className="text-xs text-muted">{label.spoken} · {item.deadline}</p>}
        </fieldset>}
      </li>)}
    </ul>
    {failed && <InlineError testId="task-suggestions-save-error">{t("Couldn't save your changes")}</InlineError>}
    <button type="submit" className="modal-button primary" disabled={busy || !folderId || !selected.length || selected.some(item => !item.title.trim())}>
      {busy ? t('Saving…') : label.save}
    </button>
  </form>
}
