import { ProgressBar } from './ProgressBar'
import { useEffect, useState } from 'react'
import type { AiView } from '../../../main/cloudAi/ipc'
import type { TestResult } from '../../../main/cloudAi/openaiCompat'
import type { LocalModel } from '../../../main/setup'
import { ASSEMBLYAI_PRESET, GROQ, keyIdOf, providerNameOf, sharedProvider, whatIsSent, XAI, xaiPairing, type AiChoice, type AiTask, type CustomProvider } from '../../../shared/aiProviders'
import type { SetupState } from '../../../shared/types'

/*
 * Settings → AI models (and the first run's same choice): for transcription and for summaries apart, Local (the models
 * Goma already offers), Groq, xAI (Grok), or any OpenAI-compatible API. One Groq key serves both jobs; a custom provider added
 * once can be picked in both. Keys are typed here, saved in the main process sealed, and never shown again.
 */

const TASKS: Array<{ task: AiTask; title: string; local: 'asr' | 'llm' }> = [
  { task: 'transcription', title: 'Transcrição de reuniões', local: 'asr' },
  { task: 'summary', title: 'Resumo de reuniões', local: 'llm' },
]
const ERRORS: Record<string, string> = {
  'no-credits': 'Sem créditos na xAI. Confira o painel de uso.',
  'xai-limit': 'Limite da xAI atingido. Confira o painel de uso.',
  'local-limit': 'Limite mensal da xAI atingido. Use IA local, escolha outro provedor ou altere o limite.',
  'invalid-key': 'Chave inválida ou sem permissão. Confira a chave e tente de novo.',
  'model-unavailable': 'Esse modelo não está disponível para esta chave. Escolha outro modelo.',
  unsupported: 'O provedor não respondeu a esse pedido neste endereço. Confira a URL e, em "Ajustes avançados", o estilo da transcrição e a URL dos resumos: um mesmo provedor pode fazer os dois, cada um num endereço. Para o AssemblyAI, use o modelo pronto.',
  'rate-limit': 'Limite de uso atingido. Espere um pouco ou confira o plano da sua conta no provedor.',
  'too-large': 'O arquivo é maior do que o provedor aceita.',
  offline: 'Não foi possível falar com o provedor. Confira a internet e a URL base.',
  'bad-url': 'URL inválida. Use o endereço https da API, terminando em /v1 na maioria dos provedores.',
  server: 'O provedor respondeu com erro. Tente de novo em instantes.',
}
const CHECKS: Record<string, string> = { key: 'Chave', model: 'Modelo', transcription: 'Transcrição de áudio', summary: 'Resumo (chat)' }
const gb = (bytes: number) => `${(bytes / 1e9).toFixed(bytes < 1e9 ? 2 : 1).replace('.', ',')} GB`

export function AiModelsPanel({ onboarding = false, onContinue }: { onboarding?: boolean; onContinue?: () => void }) {
  const [view, setView] = useState<AiView>()
  const [setup, setSetup] = useState<SetupState>()
  useEffect(() => {
    const load = () => void window.yogurt.ai.get().then(setView)
    load()
    const off = window.yogurt.ai.onChange(load)
    void window.yogurt.setup.state().then(setSetup)
    const offSetup = window.yogurt.setup.onState(setSetup)
    return () => { off(); offSetup() }
  }, [])
  if (!view) return <p role="status" className="settings-description">Carregando…</p>

  const missingKey = TASKS.map(({ task }) => view.settings[task]).find(c => c.kind !== 'local' && !view.keys[keyIdOf(c)!])
  return <div data-testid="ai-models" className="ai-models">
    <Modes view={view} setView={setView} setup={setup} onboarding={onboarding} />
    {onboarding && <div className="ai-continue">
      {missingKey && <p role="alert" className="settings-description text-danger">Salve a chave do provedor escolhido, ou escolha Local, para continuar.</p>}
      <button data-testid="ai-continue" className="ob-button primary no-drag" disabled={!!missingKey}
        onClick={async () => { await window.yogurt.ai.firstRun({ transcription: view.settings.transcription, summary: view.settings.summary }); onContinue?.() }}>
        {view.settings.transcription.kind === 'local' || view.settings.summary.kind === 'local' ? 'Continuar e baixar os modelos locais' : 'Continuar sem baixar modelos'}
      </button>
    </div>}
  </div>
}

/** One provider does everything (it picks its own speech and text models), or each job gets its own */
function Modes({ view, setView, setup, onboarding }: { view: AiView; setView: (v: AiView) => void; setup?: SetupState; onboarding: boolean }) {
  const shared = sharedProvider(view.settings)
  const [mode, setMode] = useState<'one' | 'mix'>(shared || xaiPairing(view.settings) ? 'one' : 'mix')
  return <>
    <div className="ai-modes ai-modes-top" role="radiogroup" aria-label="Como usar a IA">
      <button type="button" role="radio" aria-checked={mode === 'one'} data-testid="ai-mode-one" className="ai-mode" onClick={() => setMode('one')}>Um provedor para tudo</button>
      <button type="button" role="radio" aria-checked={mode === 'mix'} data-testid="ai-mode-mix" className="ai-mode" onClick={() => setMode('mix')}>Misturar por função</button>
    </div>
    {mode === 'one'
      ? <OneProvider view={view} setView={setView} setup={setup} onboarding={onboarding} />
      : <>
        <p className="settings-description">Escolha uma IA para transcrever e outra para resumir. Por exemplo: transcrição local (o áudio não sai daqui) e só o texto vai para a Groq.</p>
        {TASKS.map(t => <TaskSection key={t.task} {...t} view={view} setView={setView} setup={setup} onboarding={onboarding} />)}
      </>}
  </>
}

/**
 * The simple way: one provider for transcription and summaries. Local uses this computer's recommended models;
 * Groq and a custom API take one key, with their default speech and text models (changeable under "Trocar modelos").
 */
function OneProvider({ view, setView, setup, onboarding }: { view: AiView; setView: (v: AiView) => void; setup?: SetupState; onboarding: boolean }) {
  const shared = sharedProvider(view.settings)
  const pairing = xaiPairing(view.settings)
  const kindOf = (id: string | null): AiChoice['kind'] => (pairing ? 'xai' : id === 'local' ? 'local' : id === GROQ.id ? 'groq' : id === XAI.id ? 'xai' : id ? 'custom' : view.settings.summary.kind)
  const [kind, setKind] = useState<AiChoice['kind']>(kindOf(shared))
  useEffect(() => { if (shared || pairing) setKind(kindOf(shared)) }, [shared, pairing])
  const setBoth = async (t: AiChoice, s: AiChoice) => setView(await window.yogurt.ai.setBoth(t, s))
  const name = kind === 'groq' ? GROQ.name : kind === 'custom' ? view.settings.custom.find(p => p.id === shared)?.name ?? 'o provedor' : ''
  return <section className="ai-task" data-testid="ai-one">
    <div className="ai-modes" role="radiogroup" aria-label="Provedor">
      {([['local', 'Local'], ['groq', 'Groq'], ['xai', XAI.name], ['custom', 'API personalizada']] as const).map(([k, label]) =>
        <button key={k} type="button" role="radio" aria-checked={kind === k} data-testid={`ai-one-${k}`} className="ai-mode"
          onClick={() => {
            setKind(k)
            if (k === 'local' && shared !== 'local') void setBoth({ kind: 'local' }, { kind: 'local' })
            if (k === 'groq' && shared !== GROQ.id) void setBoth({ kind: 'groq', model: GROQ.models.transcription[0] }, { kind: 'groq', model: GROQ.models.summary[0] })
            if (k === 'xai' && shared !== XAI.id) void setBoth({ kind: 'xai', model: XAI.models.transcription[0] }, { kind: 'xai', model: XAI.models.summary[0] })
          }}>{label}</button>)}
    </div>
    <p className="settings-description ai-sent" data-testid="ai-one-sent">{kind === 'local'
      ? 'Nada sai deste computador: a transcrição e o resumo são feitos aqui.'
      : kind === 'xai'
      ? 'O áudio gravado vai para a xAI depois da reunião. A mesma chave gera resumos e responde perguntas.'
      : `Depois de cada reunião, o áudio vai para ${name || 'o provedor'} para virar texto, e o texto vai para gerar o resumo e os textos que você pedir.`}</p>
    {kind === 'local' && <OneLocal view={view} setup={setup} onboarding={onboarding} />}
    {kind === 'groq' && <OneGroq view={view} setView={setView} setBoth={setBoth} />}
    {kind === 'xai' && <OneXai view={view} setView={setView} setBoth={setBoth} />}
    {kind === 'custom' && <OneCustom view={view} setView={setView} setBoth={setBoth} />}
  </section>
}

/** One xAI key serves speech transcription and chat. */
function OneXai({ view, setView, setBoth }: { view: AiView; setView: (v: AiView) => void; setBoth: (t: AiChoice, s: AiChoice) => Promise<void> }) {
  const [typed, setTyped] = useState('')
  const t = view.settings.transcription, sm = view.settings.summary
  const [model, setModel] = useState(sm.kind === 'xai' ? sm.model : XAI.models.summary[0])
  return <div className="ai-provider" data-testid="ai-one-xai">
    <KeyField provider={XAI.id} view={view} setView={setView} typed={typed} setTyped={setTyped} label="Chave da xAI para transcrição, resumos e perguntas" />
    <p className="settings-description">{view.keys.xai ? 'Conectado: chave salva com segurança.' : 'Adicione uma chave para conectar.'}</p>
    <ModelField task="transcription" provider={XAI.id} value={XAI.models.transcription[0]} onChange={() => {}} suggestions={XAI.models.transcription} keyHint={view.keys.xai} />
    <ModelField task="summary" provider={XAI.id} value={model} onChange={m => { setModel(m); if (m.trim()) void setBoth(t.kind === 'xai' ? t : { kind: 'xai', model: XAI.models.transcription[0] }, { kind: 'xai', model: m.trim() }) }} suggestions={XAI.models.summary} keyHint={view.keys.xai} />
    <TestButton tasks={['transcription', 'summary']} provider={XAI.id} models={{ transcription: XAI.models.transcription[0], summary: model }} typed={typed} />
    <XaiBudget view={view} setView={setView} />
  </div>
}

function XaiBudget({ view, setView }: { view: AiView; setView: (v: AiView) => void }) {
  const usage = view.xaiUsage ?? { month: new Date().toISOString().slice(0, 7), limitUsd: 2, confirmed: 0, reserved: 0, remaining: 2, categories: { transcription: 0, summary: 0, question: 0 }, history: [] }
  const [amount, setAmount] = useState(usage.limitUsd === null ? '' : String(usage.limitUsd))
  useEffect(() => setAmount(usage.limitUsd === null ? '' : String(usage.limitUsd)), [usage.limitUsd])
  const next = new Date(Number(usage.month.slice(0, 4)), Number(usage.month.slice(5)), 1).toLocaleDateString('pt-BR')
  return <section className="ai-budget" aria-label="Limite de gasto">
    <h3 className="settings-label">Limite de gasto</h3>
    <label className="settings-description" htmlFor="xai-limit">Limite mensal (US$)</label>
    <div className="ai-budget-actions"><input id="xai-limit" type="number" min="0" step="0.01" className="settings-name-field ai-input" value={amount} onChange={e => setAmount(e.target.value)} disabled={usage.limitUsd === null} />
      <button className="workspace-button" onClick={() => { const n = Number(amount); if (Number.isFinite(n) && n >= 0) void window.yogurt.ai.setXaiLimit(n).then(setView) }}>Salvar limite</button>
      <button className="workspace-button" onClick={() => void window.yogurt.ai.setXaiLimit(usage.limitUsd === null ? 2 : null).then(setView)}>{usage.limitUsd === null ? 'Ativar limite' : 'Desativar limite'}</button></div>
    <p className="settings-description">Gasto do mês: US$ {usage.confirmed.toFixed(4)} · Restante: {usage.remaining === null ? 'sem limite' : `US$ ${usage.remaining.toFixed(4)}`} · Reservado: US$ {usage.reserved.toFixed(4)}</p>
    <progress max={usage.limitUsd || 1} value={usage.confirmed + usage.reserved} aria-label="Gasto mensal da xAI" />
    <p className="settings-description">Transcrição: US$ {usage.categories.transcription.toFixed(4)} · Resumos: US$ {usage.categories.summary.toFixed(4)} · Perguntas: US$ {usage.categories.question.toFixed(4)}</p>
    <p className="settings-description">10 horas de transcrição REST: cerca de US$ 1,00, além do custo dos resumos e perguntas. Renova em {next}.</p>
    <p className="settings-description">Na xAI, mantenha créditos pré-pagos, recarga automática desativada e limite pós-pago em US$ 0. O limite local não substitui o do painel.</p>
    <div className="ai-budget-actions"><a href="https://console.x.ai/" target="_blank" rel="noreferrer">Ver uso na xAI</a><button className="workspace-button" disabled={usage.reserved > 0} onClick={() => { if (window.confirm('Zerar apenas o histórico local de gastos da xAI?')) void window.yogurt.ai.clearXaiHistory().then(setView) }}>Zerar histórico local</button></div>
    <details><summary className="settings-description">Histórico de uso</summary><ul>{usage.history.map(p => <li key={p.month} className="settings-description">{p.month}: US$ {Object.values(p.categories).reduce((a, b) => a + b, 0).toFixed(4)}</li>)}</ul></details>
  </section>
}

function OneLocal({ view, setup, onboarding }: { view: AiView; setup?: SetupState; onboarding: boolean }) {
  const used = (kind: 'asr' | 'llm') => (view.local?.[kind] ?? []).find(r => r.selected) ?? (view.local?.[kind] ?? []).find(r => r.recommended)
  const asr = used('asr'), llm = used('llm')
  return <>
    <p className="settings-description" data-testid="ai-one-local-models">{asr || llm
      ? `Usa ${asr ? `${asr.name} para transcrever` : ''}${asr && llm ? ' e ' : ''}${llm ? `${llm.name} para resumir` : ''}${onboarding ? ', baixados depois que você continuar' : ''}.`
      : 'Os modelos recomendados para este computador são baixados depois que você continuar.'}</p>
    {!onboarding && <details className="ai-more">
      <summary>Ver e trocar modelos locais</summary>
      <p className="settings-label">Transcrição</p>
      <LocalModels kind="asr" rows={view.local?.asr ?? []} setup={setup} onboarding={false} />
      <p className="settings-label">Resumo</p>
      <LocalModels kind="llm" rows={view.local?.llm ?? []} setup={setup} onboarding={false} />
    </details>}
  </>
}

function OneGroq({ view, setView, setBoth }: { view: AiView; setView: (v: AiView) => void; setBoth: (t: AiChoice, s: AiChoice) => Promise<void> }) {
  const [typed, setTyped] = useState('')
  const t = view.settings.transcription, s = view.settings.summary
  const [models, setModels] = useState({ transcription: t.kind === 'groq' ? t.model : GROQ.models.transcription[0], summary: s.kind === 'groq' ? s.model : GROQ.models.summary[0] })
  const change = (task: AiTask, m: string) => {
    const next = { ...models, [task]: m }
    setModels(next)
    if (next.transcription.trim() && next.summary.trim()) void setBoth({ kind: 'groq', model: next.transcription.trim() }, { kind: 'groq', model: next.summary.trim() })
  }
  return <div className="ai-provider">
    <KeyField provider={GROQ.id} view={view} setView={setView} typed={typed} setTyped={setTyped} />
    <details className="ai-more">
      <summary>Trocar modelos <span className="settings-description">({models.transcription} para transcrever, {models.summary} para resumir)</span></summary>
      <ModelField task="transcription" provider={GROQ.id} value={models.transcription} onChange={m => change('transcription', m)} suggestions={GROQ.models.transcription} />
      <ModelField task="summary" provider={GROQ.id} value={models.summary} onChange={m => change('summary', m)} suggestions={GROQ.models.summary} />
    </details>
    <TestButton tasks={['transcription', 'summary']} provider={GROQ.id} models={models} typed={typed} />
  </div>
}

function OneCustom({ view, setView, setBoth }: { view: AiView; setView: (v: AiView) => void; setBoth: (t: AiChoice, s: AiChoice) => Promise<void> }) {
  const shared = sharedProvider(view.settings)
  const providers = view.settings.custom
  const [providerId, setProviderId] = useState<string>(providers.some(p => p.id === shared) ? shared! : providers[0]?.id ?? 'new')
  const t = view.settings.transcription, s = view.settings.summary
  const [models, setModels] = useState({ transcription: t.kind === 'custom' ? t.model : '', summary: s.kind === 'custom' ? s.model : '' })
  const [typed, setTyped] = useState('')
  const current = providers.find(p => p.id === providerId)
  // AssemblyAI ready-made: its models filled in, so one click on "Usar" does both jobs
  useEffect(() => {
    if (current?.style === 'assemblyai') setModels(m => ({ transcription: m.transcription || ASSEMBLYAI_PRESET.models.transcription[0], summary: m.summary || ASSEMBLYAI_PRESET.models.summary[0] }))
  }, [current?.id])
  const inUse = shared === providerId && t.kind === 'custom' && s.kind === 'custom' && t.model === models.transcription.trim() && s.model === models.summary.trim()
  return <div className="ai-provider">
    <ProviderPicker id="one" providers={providers} value={providerId} onChange={setProviderId} onSaved={async id => { setView(await window.yogurt.ai.get()); setProviderId(id) }} />
    {current && <>
      <p className="settings-description">{current.baseUrl}{current.chatUrl ? ` · resumos: ${current.chatUrl}` : ''}</p>
      <KeyField provider={current.id} view={view} setView={setView} typed={typed} setTyped={setTyped} />
      <ModelField task="transcription" provider={current.id} value={models.transcription} onChange={m => setModels({ ...models, transcription: m })} suggestions={current.style === 'assemblyai' ? ASSEMBLYAI_PRESET.models.transcription : []} label="Modelo de transcrição (áudio)" />
      <ModelField task="summary" provider={current.id} value={models.summary} onChange={m => setModels({ ...models, summary: m })} suggestions={current.style === 'assemblyai' ? ASSEMBLYAI_PRESET.models.summary : []} label="Modelo de resumo (texto)" />
      <p className="settings-description">Se este provedor só fizer resumo, o teste avisa. Nesse caso use “Misturar por função” e deixe a transcrição em outro lugar.</p>
      <div className="ai-key-row">
        <TestButton tasks={['transcription', 'summary']} provider={current.id} models={models} typed={typed} />
        <button className="workspace-button primary" data-testid="ai-one-custom-use" disabled={!models.transcription.trim() || !models.summary.trim() || inUse || !view.keys[current.id]}
          onClick={() => void setBoth({ kind: 'custom', providerId: current.id, model: models.transcription.trim() }, { kind: 'custom', providerId: current.id, model: models.summary.trim() })}>
          {inUse ? 'Em uso' : 'Usar este provedor para tudo'}</button>
      </div>
    </>}
  </div>
}


type ProviderForm = { name: string; baseUrl: string; chatUrl?: string; style?: 'openai' | 'assemblyai'; auth?: 'bearer' | 'key' }

/** Name and address of a provider to add, with AssemblyAI ready-made and the settings for any other service that is not plain OpenAI-style */
function ProviderFields({ idp, form, setForm }: { idp: string; form: ProviderForm; setForm: (f: ProviderForm) => void }) {
  const assembly = form.style === 'assemblyai'
  return <>
    <div className="ai-field">
      <span className="settings-description">Um modelo pronto</span>
      <div className="ai-key-row">
        <button type="button" className="workspace-button" data-testid={`ai-preset-assemblyai-${idp}`} aria-pressed={assembly}
          onClick={() => setForm({ name: ASSEMBLYAI_PRESET.name, baseUrl: ASSEMBLYAI_PRESET.baseUrl, chatUrl: ASSEMBLYAI_PRESET.chatUrl, style: ASSEMBLYAI_PRESET.style, auth: ASSEMBLYAI_PRESET.auth })}>AssemblyAI</button>
        <span className="settings-description">Transcreve com identificação de quem fala e resume pelo gateway de IA deles, com a mesma chave.</span>
      </div>
    </div>
    <div className="ai-field"><label className="settings-description" htmlFor={`ai-new-name-${idp}`}>Nome do provedor</label>
      <input id={`ai-new-name-${idp}`} data-testid={`ai-new-name-${idp}`} className="settings-name-field ai-input" value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} placeholder="Ex.: OpenAI, Together, servidor próprio" /></div>
    <div className="ai-field"><label className="settings-description" htmlFor={`ai-new-url-${idp}`}>{assembly ? 'URL da transcrição' : 'URL base'}</label>
      <input id={`ai-new-url-${idp}`} data-testid={`ai-new-url-${idp}`} className="settings-name-field ai-input" value={form.baseUrl} onChange={e => setForm({ ...form, baseUrl: e.target.value })} placeholder="https://api.exemplo.com/v1" spellCheck={false} /></div>
    <details className="ai-more" open={assembly}>
      <summary>Ajustes avançados (serviço que não é no padrão OpenAI)</summary>
      <div className="ai-field"><label className="settings-description" htmlFor={`ai-new-style-${idp}`}>Como o áudio é transcrito</label>
        <select id={`ai-new-style-${idp}`} data-testid={`ai-new-style-${idp}`} className="settings-select" value={form.style ?? 'openai'} onChange={e => setForm({ ...form, style: e.target.value === 'assemblyai' ? 'assemblyai' : 'openai' })}>
          <option value="openai">Padrão OpenAI (audio/transcriptions)</option>
          <option value="assemblyai">Estilo AssemblyAI (enviar, transcrever, aguardar)</option>
        </select></div>
      <div className="ai-field"><label className="settings-description" htmlFor={`ai-new-chat-${idp}`}>URL dos resumos (se for outra)</label>
        <input id={`ai-new-chat-${idp}`} data-testid={`ai-new-chat-${idp}`} className="settings-name-field ai-input" value={form.chatUrl ?? ''} onChange={e => setForm({ ...form, chatUrl: e.target.value })} placeholder="Em branco: usa a URL acima" spellCheck={false} /></div>
      <div className="ai-field"><label className="settings-description" htmlFor={`ai-new-auth-${idp}`}>Como a chave é enviada</label>
        <select id={`ai-new-auth-${idp}`} data-testid={`ai-new-auth-${idp}`} className="settings-select" value={form.auth ?? 'bearer'} onChange={e => setForm({ ...form, auth: e.target.value === 'key' ? 'key' : 'bearer' })}>
          <option value="bearer">Authorization: Bearer chave</option>
          <option value="key">Authorization: chave (sem "Bearer")</option>
        </select></div>
    </details>
  </>
}

/** A custom provider to pick, or a new one to add (name, base URL, key) */
function ProviderPicker({ id, providers, value, onChange, onSaved }: { id: string; providers: CustomProvider[]; value: string; onChange: (v: string) => void; onSaved: (id: string) => Promise<void> }) {
  const [form, setForm] = useState<ProviderForm>({ name: '', baseUrl: '' })
  const [key, setKey] = useState('')
  const [error, setError] = useState('')
  return <>
    <div className="ai-field">
      <label className="settings-description" htmlFor={`ai-provider-${id}`}>Provedor</label>
      <select id={`ai-provider-${id}`} data-testid={`ai-provider-${id}`} className="settings-select" value={value} onChange={e => { onChange(e.target.value); setError('') }}>
        {providers.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
        <option value="new">Cadastrar novo provedor…</option>
      </select>
    </div>
    {value === 'new' && <form className="ai-new" onSubmit={async e => {
      e.preventDefault(); setError('')
      const got = await window.yogurt.ai.saveProvider(form)
      if (!got.ok) { setError(got.error === 'bad-url' ? ERRORS['bad-url'] : 'Dê um nome ao provedor.'); return }
      const keyError = key.trim() ? (await window.yogurt.ai.saveKey(got.id, key)).keyError : undefined
      setKey(''); setForm({ name: '', baseUrl: '' }); await onSaved(got.id)
      if (keyError) setError(keyError)
    }}>
      <ProviderFields idp={id} form={form} setForm={setForm} />
      <div className="ai-field"><label className="settings-description" htmlFor={`ai-new-key-${id}`}>Chave de API</label>
        <input id={`ai-new-key-${id}`} data-testid={`ai-new-key-${id}`} type="password" autoComplete="off" className="settings-name-field ai-input" value={key} onChange={e => setKey(e.target.value)} /></div>
      <button type="submit" className="workspace-button primary" data-testid={`ai-new-save-${id}`}>Salvar provedor</button>
    </form>}
    {error && <p role="alert" className="settings-description text-danger">{error}</p>}
  </>
}

function TaskSection({ task, title, local, view, setView, setup, onboarding }: {
  task: AiTask; title: string; local: 'asr' | 'llm'; view: AiView; setView: (v: AiView) => void; setup?: SetupState; onboarding: boolean
}) {
  const choice = view.settings[task]
  const [mode, setMode] = useState<AiChoice['kind']>(choice.kind)
  useEffect(() => setMode(choice.kind), [choice.kind])
  const choose = async (c: AiChoice) => setView(await window.yogurt.ai.setChoice(task, c))
  const providerName = choice.kind === 'local' ? '' : providerNameOf(view.settings, choice)
  const modes = [['local', 'Local'], ['groq', 'Groq'], ['xai', XAI.name], ['custom', 'API personalizada']] as const

  return <section className="ai-task" aria-labelledby={`ai-${task}`} data-testid={`ai-${task}`}>
    <h3 id={`ai-${task}`} className="settings-label">{title}</h3>
    <div className="ai-modes" role="radiogroup" aria-label={title}>
      {modes.map(([k, label]) =>
        <button key={k} type="button" role="radio" aria-checked={mode === k} data-testid={`ai-${task}-${k}`} className="ai-mode"
          onClick={() => {
            setMode(k)
            if (k === 'local' && choice.kind !== 'local') void choose({ kind: 'local' })
            if (k === 'groq' && choice.kind !== 'groq') void choose({ kind: 'groq', model: GROQ.models[task][0] })
            if (k === 'xai' && choice.kind !== 'xai') void choose({ kind: 'xai', model: XAI.models[task][0] })
          }}>{label}</button>)}
    </div>
    <p className="settings-description ai-sent" data-testid={`ai-${task}-sent`}>{whatIsSent(task, mode === 'local' ? { kind: 'local' } : choice.kind === mode ? choice : { kind: 'groq', model: '' }, mode === 'groq' ? GROQ.name : mode === 'xai' ? XAI.name : providerName || 'o provedor')}</p>

    {mode === 'local' && <LocalModels kind={local} rows={view.local?.[local] ?? []} setup={setup} onboarding={onboarding} />}
    {mode === 'groq' && <GroqSetup task={task} view={view} setView={setView} choice={choice.kind === 'groq' ? choice : null} choose={choose} />}
    {mode === 'xai' && <XaiSetup task={task} view={view} setView={setView} choice={choice.kind === 'xai' ? choice : null} choose={choose} />}
    {mode === 'custom' && <CustomSetup task={task} view={view} setView={setView} choice={choice.kind === 'custom' ? choice : null} choose={choose} />}
  </section>
}

function LocalModels({ kind, rows, setup, onboarding }: { kind: 'asr' | 'llm'; rows: LocalModel[]; setup?: SetupState; onboarding: boolean }) {
  const dl = setup?.aiModelDownload
  if (onboarding) {
    const rec = rows.find(r => r.recommended)
    return <p className="settings-description">{rec ? `Modelo recomendado para este computador: ${rec.name} (${gb(rec.bytes)}). Ele é baixado depois que você continuar.` : 'O modelo recomendado para este computador é baixado depois que você continuar.'}</p>
  }
  if (!rows.length) return <p className="settings-description">Nenhum modelo local roda bem neste computador. Use um provedor na nuvem para esta função.</p>
  return <ul className="ai-local" data-testid={`ai-local-${kind}`}>
    {rows.map(r => {
      const mine = dl?.kind === kind && dl.id === r.id
      return <li key={r.id} className="ai-local-row">
        <div className="min-w-0">
          <p className="settings-label">{r.name}
            {r.recommended && <span className="ai-badge">Recomendado</span>}
            {r.selected && <span className="ai-badge ai-badge-on">Em uso</span>}
            {r.installed && !r.selected && <span className="ai-badge ai-badge-quiet">Baixado</span>}
          </p>
          <p className="settings-description">{gb(r.bytes)}{r.note ? ` · ${r.note}` : ''}</p>
          {mine && !dl!.error && <ProgressBar label={r.name} value={dl!.fraction * 100} />}
          {mine && dl!.error && <p role="alert" className="settings-description text-danger">{dl!.error}</p>}
        </div>
        {r.selected ? null
          : r.installed ? <button className="workspace-button" data-testid={`ai-local-use-${r.id}`} onClick={() => void window.yogurt.ai.localSelect(kind, r.id)}>Usar este</button>
          : <button className="workspace-button" data-testid={`ai-local-download-${r.id}`} disabled={!!dl && !dl.error}
            onClick={() => void window.yogurt.ai.localDownload(kind, r.id)}>{mine && !dl!.error ? `Baixando ${Math.round(dl!.fraction * 100)}%` : 'Baixar'}</button>}
      </li>
    })}
  </ul>
}

/** The key field for a provider: typed and saved once (Groq's serves both jobs), then only a hint */
function KeyField({ provider, view, setView, typed, setTyped, label = 'Chave de API' }: { provider: string; view: AiView; setView: (v: AiView) => void; typed: string; setTyped: (k: string) => void; label?: string }) {
  const hint = view.keys[provider]
  const [editing, setEditing] = useState(false)
  const [keyError, setKeyError] = useState('')
  if (hint && !editing) return <div className="ai-key-saved">
    <span className="settings-description" data-testid={`ai-key-hint-${provider}`}>Chave salva: {hint}</span>
    <button className="workspace-button" onClick={() => setEditing(true)}>Trocar chave</button>
    <button className="workspace-button" onClick={async () => setView(await window.yogurt.ai.removeKey(provider))}>Remover</button>
  </div>
  return <div className="ai-field">
    <label className="settings-description" htmlFor={`ai-key-${provider}`}>{label}</label>
    <div className="ai-key-row">
      <input id={`ai-key-${provider}`} data-testid={`ai-key-${provider}`} type="password" autoComplete="off" spellCheck={false} className="settings-name-field ai-input"
        value={typed} onChange={e => setTyped(e.target.value)} placeholder={provider === GROQ.id ? 'gsk_…' : provider === XAI.id ? 'xai-…' : 'sk-…'} />
      <button className="workspace-button primary" data-testid={`ai-key-save-${provider}`} disabled={!typed.trim()}
        onClick={async () => {
          const next = await window.yogurt.ai.saveKey(provider, typed)
          setView(next)
          // no system keychain: nothing was saved, so the typed key stays for another try
          if (next.keyError) { setKeyError(next.keyError); return }
          setKeyError(''); setTyped(''); setEditing(false)
        }}>Salvar chave</button>
    </div>
    {keyError && <p role="alert" data-testid={`ai-key-error-${provider}`} className="settings-description text-danger">{keyError}</p>}
    <p className="settings-description">Fica guardada no cofre do sistema, neste computador. Não vai para backups, exportações nem sincronização.</p>
  </div>
}

/** Test connection for one job, or both at once (one provider for everything): what each could check, in order */
function TestButton({ task, tasks, provider, model, models, typed }: { task?: AiTask; tasks?: AiTask[]; provider: string; model?: string; models?: Record<AiTask, string>; typed: string }) {
  const jobs = tasks ?? [task!]
  const modelOf = (t: AiTask) => (models ? models[t] : model ?? '')
  const [busy, setBusy] = useState(false)
  const [results, setResults] = useState<Array<{ task: AiTask; result: TestResult }>>()
  const id = jobs.join('-')
  return <div className="ai-test">
    <button className="workspace-button" data-testid={`ai-test-${id}`} disabled={busy || jobs.some(t => !modelOf(t).trim())}
      onClick={async () => {
        setBusy(true); setResults(undefined)
        try {
          const out: Array<{ task: AiTask; result: TestResult }> = []
          for (const t of jobs) out.push({ task: t, result: await window.yogurt.ai.test(t, provider, modelOf(t), typed || undefined) })
          setResults(out)
        } finally { setBusy(false) }
      }}>
      {busy ? 'Testando…' : 'Testar conexão'}</button>
    {results && <ul className="ai-checks" data-testid={`ai-test-result-${id}`} aria-live="polite">
      {results.flatMap(({ task: t, result }, i) => result.checked
        // the key and model lines once when both jobs share them
        .filter(c => i === 0 || (c.what !== 'key') )
        .map(c => <li key={`${t}-${c.what}`} className={c.ok ? 'ok' : 'bad'}>
          {c.ok ? '✓' : '✕'} {c.what === 'model' && jobs.length > 1 ? `Modelo de ${t === 'transcription' ? 'transcrição' : 'resumo'}` : CHECKS[c.what]}{c.ok ? ': ok' : `: ${ERRORS[c.error ?? 'server']}`}{!c.ok && c.reason ? <span className="settings-description" data-testid="ai-test-reason"> Resposta do provedor: {c.reason}</span> : null}</li>))}
      {results.every(r => r.result.ok) && <li className="ok">Tudo certo: {jobs.length > 1 ? 'transcrever e resumir' : jobs[0] === 'transcription' ? 'transcrever' : 'resumir'} com este provedor.</li>}
    </ul>}
  </div>
}

function ModelField({ task, provider, value, onChange, suggestions, label = 'Modelo', keyHint }: { task: AiTask; provider: string; value: string; onChange: (m: string) => void; suggestions: readonly string[]; label?: string; /** the saved key's hint: the list is read again once a key is saved */ keyHint?: string }) {
  const [listed, setListed] = useState<string[] | null>(null)
  useEffect(() => { void window.yogurt.ai.models(provider).then(setListed) }, [provider, keyHint])
  // a model fit for the job, from what the provider lists (whisper models for transcription, the rest for summaries)
  const fit = (listed ?? []).filter(m => (task === 'transcription') === /whisper|transcri|audio/i.test(m))
  const options = [...new Set([...suggestions, ...fit])]
  return <div className="ai-field">
    <label className="settings-description" htmlFor={`ai-model-${task}-${provider}`}>{label}</label>
    <input id={`ai-model-${task}-${provider}`} data-testid={`ai-model-${task}`} list={`ai-models-${task}-${provider}`} className="settings-name-field ai-input"
      value={value} onChange={e => onChange(e.target.value)} spellCheck={false} />
    <datalist id={`ai-models-${task}-${provider}`}>{options.map(m => <option key={m} value={m} />)}</datalist>
  </div>
}

function GroqSetup({ task, view, setView, choice, choose }: { task: AiTask; view: AiView; setView: (v: AiView) => void; choice: { model: string } | null; choose: (c: AiChoice) => Promise<void> }) {
  const [typed, setTyped] = useState('')
  const [model, setModel] = useState(choice?.model ?? GROQ.models[task][0])
  useEffect(() => { if (choice) setModel(choice.model) }, [choice?.model])
  const other: AiTask = task === 'transcription' ? 'summary' : 'transcription'
  return <div className="ai-provider">
    <KeyField provider={GROQ.id} view={view} setView={setView} typed={typed} setTyped={setTyped} />
    {view.keys[GROQ.id] && view.settings[other].kind === 'groq' && <p className="settings-description">A mesma chave da Groq vale para as duas funções.</p>}
    <ModelField task={task} provider={GROQ.id} value={model} onChange={m => { setModel(m); if (m.trim()) void choose({ kind: 'groq', model: m.trim() }) }} suggestions={GROQ.models[task]} />
    <TestButton task={task} provider={GROQ.id} model={model} typed={typed} />
  </div>
}

function XaiSetup({ task, view, setView, choice, choose }: { task: AiTask; view: AiView; setView: (v: AiView) => void; choice: { model: string } | null; choose: (c: AiChoice) => Promise<void> }) {
  const [typed, setTyped] = useState('')
  const [model, setModel] = useState(choice?.model ?? XAI.models[task][0])
  useEffect(() => { if (choice) setModel(choice.model) }, [choice?.model])
  return <div className="ai-provider" data-testid="ai-xai-setup">
    <p className="settings-description">{XAI.baseUrl}</p>
    <KeyField provider={XAI.id} view={view} setView={setView} typed={typed} setTyped={setTyped} />
    <ModelField task={task} provider={XAI.id} value={model} onChange={m => { setModel(m); if (m.trim()) void choose({ kind: 'xai', model: m.trim() }) }} suggestions={XAI.models[task]} keyHint={view.keys[XAI.id]} />
    <TestButton task={task} provider={XAI.id} model={model} typed={typed} />
    <XaiBudget view={view} setView={setView} />
  </div>
}

function CustomSetup({ task, view, setView, choice, choose }: { task: AiTask; view: AiView; setView: (v: AiView) => void; choice: { providerId: string; model: string } | null; choose: (c: AiChoice) => Promise<void> }) {
  const providers = view.settings.custom
  const [providerId, setProviderId] = useState<string>(choice?.providerId ?? providers[0]?.id ?? 'new')
  const [model, setModel] = useState(choice?.model ?? '')
  const [typed, setTyped] = useState('')
  const [form, setForm] = useState<ProviderForm>({ name: '', baseUrl: '' })
  const [error, setError] = useState('')
  const current: CustomProvider | undefined = providers.find(p => p.id === providerId)
  const used = choice && choice.providerId === providerId && choice.model === model.trim()

  return <div className="ai-provider">
    <div className="ai-field">
      <label className="settings-description" htmlFor={`ai-provider-${task}`}>Provedor</label>
      <select id={`ai-provider-${task}`} data-testid={`ai-provider-${task}`} className="settings-select" value={providerId}
        onChange={e => { setProviderId(e.target.value); setError('') }}>
        {providers.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
        <option value="new">Cadastrar novo provedor…</option>
      </select>
    </div>
    {providerId === 'new' ? <form className="ai-new" onSubmit={async e => {
      e.preventDefault(); setError('')
      const got = await window.yogurt.ai.saveProvider(form)
      if (!got.ok) { setError(got.error === 'bad-url' ? ERRORS['bad-url'] : 'Dê um nome ao provedor.'); return }
      const keyError = typed.trim() ? (await window.yogurt.ai.saveKey(got.id, typed)).keyError : undefined
      setTyped(''); setView(await window.yogurt.ai.get()); setProviderId(got.id)
      if (keyError) setError(keyError)
    }}>
      <ProviderFields idp={task} form={form} setForm={setForm} />
      <div className="ai-field"><label className="settings-description" htmlFor={`ai-new-key-${task}`}>Chave de API</label>
        <input id={`ai-new-key-${task}`} data-testid={`ai-new-key-${task}`} type="password" autoComplete="off" className="settings-name-field ai-input" value={typed} onChange={e => setTyped(e.target.value)} /></div>
      <button type="submit" className="workspace-button primary" data-testid={`ai-new-save-${task}`}>Salvar provedor</button>
    </form> : current && <>
      <p className="settings-description">{current.baseUrl}{current.chatUrl ? ` · resumos: ${current.chatUrl}` : ''}</p>
      <KeyField provider={current.id} view={view} setView={setView} typed={typed} setTyped={setTyped} />
      <ModelField task={task} provider={current.id} value={model} onChange={setModel} suggestions={current.style === 'assemblyai' ? ASSEMBLYAI_PRESET.models[task] : []} />
      <div className="ai-key-row">
        <TestButton task={task} provider={current.id} model={model} typed={typed} />
        <button className="workspace-button primary" data-testid={`ai-custom-use-${task}`} disabled={!model.trim() || !!used || !view.keys[current.id]}
          onClick={() => void choose({ kind: 'custom', providerId: current.id, model: model.trim() })}>{used ? 'Em uso' : 'Usar este provedor'}</button>
      </div>
      <button className="workspace-button ai-remove" onClick={async () => { setView(await window.yogurt.ai.removeProvider(current.id)); setProviderId('new') }}>Remover provedor</button>
    </>}
    {error && <p role="alert" className="settings-description text-danger">{error}</p>}
  </div>
}
