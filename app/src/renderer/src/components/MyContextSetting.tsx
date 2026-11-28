import { useEffect, useState } from 'react'
import { GROQ, whereMyContextGoes, type AiChoice } from '../../../shared/aiProviders'
import { MY_CONTEXT_MAX } from '../../../shared/myContext'
import { myContextLabels } from '../myContextLabels'

/** Settings → Meu contexto: a few lines about the person, saved in settings.json and sent as background to the AI */
export function MyContextSetting() {
  const label = myContextLabels()
  const [saved, setSaved] = useState<string>()
  const [text, setText] = useState('')
  const [status, setStatus] = useState<'saving' | 'saved' | 'failed'>()
  const [sent, setSent] = useState<string>()
  useEffect(() => {
    let active = true
    void window.yogurt.settings.get().then(p => { if (active) { setSaved(p.myContext); setText(p.myContext) } }).catch(() => { if (active) setSaved('') })
    const where = () => void window.yogurt.ai.get().then(view => {
      if (!active) return
      const choice: AiChoice = view.settings.summary
      const name = choice.kind === 'groq' ? GROQ.name : choice.kind === 'custom' ? view.settings.custom.find(p => p.id === choice.providerId)?.name ?? 'o provedor' : ''
      setSent(whereMyContextGoes(choice, name))
    }).catch(() => {})
    where()
    const off = window.yogurt.ai.onChange(where)
    return () => { active = false; off() }
  }, [])
  const save = async () => {
    if (saved === undefined || status === 'saving' || text.trim() === saved) return
    setStatus('saving')
    try {
      const kept = await window.yogurt.settings.setMyContext(text)
      setSaved(kept); setText(kept); setStatus('saved')
    } catch { setStatus('failed') }
  }
  const dirty = saved !== undefined && text.trim() !== saved
  return <div className="settings-group" data-testid="settings-my-context">
    <div className="settings-row" style={{ alignItems: 'stretch', flexDirection: 'column' }}>
      <div className="settings-row-copy">
        <label htmlFor="settings-my-context" className="settings-label">{label.label}</label>
        <p id="settings-my-context-description" className="settings-description">{label.description}</p>
      </div>
      <textarea id="settings-my-context" data-testid="settings-my-context-text" aria-describedby="settings-my-context-description settings-my-context-sent"
        value={text} maxLength={MY_CONTEXT_MAX} rows={6} disabled={saved === undefined} placeholder={label.placeholder}
        onChange={e => { setText(e.target.value); setStatus(undefined) }} onBlur={() => void save()}
        className="w-full resize-y rounded-lg border border-line bg-[var(--control)] p-2.5 text-sm leading-relaxed text-ink" />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="settings-description tabular-nums" style={{ marginTop: 0 }}>
          {label.count.replace('{n}', String(text.length)).replace('{max}', String(MY_CONTEXT_MAX))}
          {status && <span role="status" data-testid="settings-my-context-status" className={status === 'failed' ? 'text-danger' : undefined}>
            {' · '}{status === 'saving' ? label.saving : status === 'saved' ? label.saved : label.failed}
          </span>}
        </span>
        <button type="button" data-testid="settings-my-context-save" className="workspace-button" disabled={!dirty || status === 'saving'}
          onMouseDown={e => e.preventDefault()} onClick={() => void save()}>{label.save}</button>
      </div>
      {sent && <p id="settings-my-context-sent" data-testid="settings-my-context-sent" className="settings-description ai-sent" style={{ marginTop: 0 }}>{sent}</p>}
    </div>
  </div>
}
