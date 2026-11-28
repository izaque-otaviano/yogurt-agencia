import { useEffect, useState } from 'react'
import type { AiView } from '../../../main/cloudAi/ipc'
import { GROQ, keyIdOf, providerNameOf, sharedProvider, xaiPairing, type AiTask } from '../../../shared/aiProviders'
import type { SetupState } from '../../../shared/types'

/**
 * Sidebar: which AI does each job right now, at a glance; when a job has none ready (no model downloaded, a cloud
 * provider without its key), it says so and offers to choose. Clicking opens Settings → AI models.
 */
type Line = { task: AiTask; label: string; value: string; full?: string; ready: boolean; busy?: boolean }

const shortModel = (m: string) => m.replace(/^openai\//, '').replace(/^whisper-/, 'Whisper ').replace(/large-v3-turbo/, 'turbo')

export function aiLines(view: AiView, setup: SetupState | undefined): Line[] {
  return (['transcription', 'summary'] as const).map(task => {
    const label = task === 'transcription' ? 'Transcrição' : 'Resumo'
    const c = view.settings[task]
    if (c.kind === 'local') {
      const rows = view.local?.[task === 'transcription' ? 'asr' : 'llm'] ?? []
      const inUse = rows.find(r => r.selected)
      if (inUse) return { task, label, value: `Local · ${shortModel(inUse.name)}`, full: `Local · ${inUse.name}`, ready: true }
      const fraction = task === 'transcription'
        ? setup?.phase === 'downloading' ? setup.fraction : undefined
        : setup?.notesDownloading ? setup.notesFraction ?? 0 : undefined
      if (fraction !== undefined) return { task, label, value: `Local · baixando ${Math.round(fraction * 100)}%`, ready: false, busy: true }
      if (setup?.phase === 'checking') return { task, label, value: 'Local · preparando…', ready: false, busy: true }
      return { task, label, value: 'Nenhuma pronta', ready: false }
    }
    const name = providerNameOf(view.settings, c)
    const hasKey = !!view.keys[keyIdOf(c)!]
    return hasKey ? { task, label, value: `${name} · ${shortModel(c.model)}`, full: `${name} · ${c.model}`, ready: true } : { task, label, value: `${name} sem chave`, ready: false }
  })
}

/** One provider doing both jobs, all ready: a single line ("Groq · transcrição e resumo"), the models in its tooltip */
export function cardLines(view: AiView, setup: SetupState | undefined): Line[] {
  const lines = aiLines(view, setup)
  const one = sharedProvider(view.settings)
  // Grok summarises only: the transcription line says who does the audio (here or Groq), the summary line Grok
  if (xaiPairing(view.settings)) return lines.map(l => l.task === 'summary' && l.ready ? { ...l, full: `${l.full ?? l.value} · só resumo (o xAI não transcreve áudio)` } : l)
  if (!one || !lines.every(l => l.ready)) return lines
  const name = one === 'local' ? 'Local' : one === GROQ.id ? GROQ.name : view.settings.custom.find(p => p.id === one)?.name ?? 'API'
  return [{ task: 'summary', label: 'Transcrição e resumo', value: name, full: lines.map(l => `${l.label}: ${l.full ?? l.value}`).join(' · '), ready: true }]
}

export function AiStatusCard({ go }: { go: (route: string) => void }) {
  const [view, setView] = useState<AiView>()
  const [setup, setSetup] = useState<SetupState>()
  useEffect(() => {
    if (!window.yogurt.ai) return
    const load = () => void window.yogurt.ai.get().then(setView).catch(() => {})
    load()
    const offAi = window.yogurt.ai.onChange(load)
    void window.yogurt.setup.state().then(setSetup).catch(() => {})
    // a download finishing changes what's in use: read the AI view again then
    let last = ''
    const offSetup = window.yogurt.setup.onState(s => {
      setSetup(s)
      const key = `${s.phase}|${!!s.notesDownloading}|${!!s.aiModelDownload}`
      if (key !== last) { last = key; load() }
    })
    return () => { offAi(); offSetup() }
  }, [])
  if (!view) return null
  const lines = cardLines(view, setup)
  const missing = lines.some(l => !l.ready && !l.busy)
  return <button type="button" data-testid="ai-status" className={`ai-status no-drag${missing ? ' ai-status-missing' : ''}`}
    onClick={() => go('/settings/ai-models')} aria-label={`Modelos de IA. ${lines.map(l => `${l.label}: ${l.value}`).join('. ')}`}>
    <span className="ai-status-head">Modelos de IA<span className="ai-status-action">{missing ? 'Escolher IA' : 'Alterar'}</span></span>
    {lines.map(l => <span key={l.task} className="ai-status-line" data-testid={`ai-status-${l.task}`}>
      <span className={`ai-status-dot${l.ready ? ' on' : l.busy ? ' busy' : ''}`} aria-hidden="true" />
      <span className="ai-status-label">{l.label}</span>
      <span className="ai-status-value" title={l.full ?? l.value}>{l.value}</span>
    </span>)}
  </button>
}
