import { useEffect, useState } from 'react'
import { quickTaskEdits, quickTaskFolder, quickTaskMeta, isProjectDate, type TaskSuggestion, type TaskSuggestionView } from '../../../shared/taskSuggestions'
import type { Folder } from '../../../shared/types'
import { language } from '../../../shared/i18n'
import { flowLabels } from '../flowLabels'
import { toasts } from './TrashToast'

/** the suggestions the person put off ("Agora não"), so the card stays away until new ones come */
const dismissKey = (id: string) => `goma.quick-tasks.${id}`
const signature = (items: TaskSuggestion[]) => items.map(item => item.key).sort().join(',')
const readDismissed = (id: string) => { try { return localStorage.getItem(dismissKey(id)) } catch { return null } }

/**
 * Goma: after the summary, the meeting's suggested tasks in one compact card at the top of the note: all checked,
 * "Adicionar selecionadas" saves them to the folder's project tasks through the same approval as the full review
 * (which stays in the dock for editing). A meeting in no folder, or in several, asks which folder first.
 */
export function QuickTasks({ id, disabled }: { id: string; disabled: boolean }) {
  const label = flowLabels()
  const [view, setView] = useState<TaskSuggestionView>()
  const [checked, setChecked] = useState<Set<string>>(new Set())
  const [folders, setFolders] = useState<Folder[]>()
  const [folderId, setFolderId] = useState('')
  const [asking, setAsking] = useState(false)
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  const [dismissed, setDismissed] = useState(() => readDismissed(id))

  useEffect(() => {
    let version = 0
    const load = () => {
      const request = ++version
      void window.yogurt.taskSuggestions.get(id).then(value => {
        if (version !== request) return
        setView(value)
        setChecked(new Set(value.items.map(item => item.key)))
      }, () => {})
    }
    const off = window.yogurt.taskSuggestions.onChange(changed => { if (changed === id) load() })
    load()
    return () => { version++; off() }
  }, [id])
  useEffect(() => {
    let active = true
    const load = () => void Promise.all([window.yogurt.folders.list(), window.yogurt.folders.of(id)]).then(([all, assigned]) => {
      if (!active) return
      setFolders(all)
      const own = quickTaskFolder(assigned)
      setAsking(!own)
      setFolderId(current => own ?? (all.some(f => f.id === current) ? current : ''))
    }, () => {})
    load()
    const off = window.yogurt.folders.onChange(load)
    return () => { active = false; off() }
  }, [id])

  const items = view?.status === 'ready' ? view.items : []
  if (!items.length || !folders || dismissed === signature(items)) return null
  const edits = quickTaskEdits(items, checked)
  const date = (iso: string) => isProjectDate(iso) ? new Intl.DateTimeFormat(language(), { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(iso)) : iso
  const add = async () => {
    if (busy || !folderId || !edits.length) return
    setBusy(true); setFailed(false)
    try {
      if (!await window.yogurt.taskSuggestions.approve(id, folderId, edits)) throw new Error('Not saved')
      toasts.add({ title: label.added(edits.length, folders.find(f => f.id === folderId)?.name ?? '') })
    } catch { setFailed(true) } finally { setBusy(false) }
  }
  return <section className="quick-tasks" data-testid="quick-tasks" aria-labelledby="quick-tasks-title">
    <div className="quick-tasks-head">
      <h2 id="quick-tasks-title" className="quick-tasks-title">{label.tasksFound(items.length)}</h2>
      <p className="quick-tasks-hint">{label.tasksHint}</p>
    </div>
    <ul className="quick-tasks-list">
      {items.map(item => {
        const meta = quickTaskMeta(item)
        return <li key={item.key}>
          <label className="quick-task">
            <input type="checkbox" data-testid="quick-task-check" checked={checked.has(item.key)} disabled={busy}
              onChange={e => setChecked(current => { const next = new Set(current); if (e.target.checked) next.add(item.key); else next.delete(item.key); return next })} />
            <span className="quick-task-text">
              <span className="quick-task-title">{item.title}</span>
              {(meta.owner || meta.deadline) && <span className="quick-task-meta">
                {meta.owner && <span>{meta.owner}</span>}
                {meta.deadline && <span>{isProjectDate(meta.deadline) ? `${label.due} ${date(meta.deadline)}` : meta.deadline}</span>}
              </span>}
            </span>
          </label>
        </li>
      })}
    </ul>
    <div className="quick-tasks-actions">
      {asking && (folders.length
        ? <label className="quick-tasks-folder"><span>{label.whichFolder}</span>
          <select data-testid="quick-tasks-folder" value={folderId} disabled={busy} onChange={e => setFolderId(e.target.value)}>
            <option value="">{label.chooseFolder}</option>
            {folders.map(folder => <option key={folder.id} value={folder.id}>{folder.name}</option>)}
          </select>
        </label>
        : <p className="quick-tasks-hint">{label.noFolders}</p>)}
      <span className="quick-tasks-spacer" />
      <button type="button" className="workspace-button" data-testid="quick-tasks-dismiss" disabled={busy} onClick={() => {
        const value = signature(items)
        try { localStorage.setItem(dismissKey(id), value) } catch { /* only for this window */ }
        setDismissed(value)
      }}>{label.notNow}</button>
      <button type="button" className="modal-button primary" data-testid="quick-tasks-add" disabled={disabled || busy || !folderId || !edits.length}
        onClick={() => void add()}>{busy ? label.adding : label.addSelected}{!busy && edits.length > 0 && edits.length < items.length ? ` (${edits.length})` : ''}</button>
    </div>
    {failed && <p role="alert" className="text-xs text-danger">{label.addFailed}</p>}
  </section>
}
