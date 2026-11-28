import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { recipeQuestion, type MeetingWorkflow } from '../../../shared/meetingWorkflows'
import { workflowName } from '../workflowLabels'
import { recipeLabels } from '../recipeLabels'
import { useLanguage } from '../i18n'
import { InlineError } from '../components/InlineError'
import { LoadingContent } from '../components/LoadingContent'
import { toasts } from '../components/TrashToast'
import { RecipeEditorDialog } from '../components/RecipeForm'
import { RecipeCover, RecipeDetailDialog, TemplatesDialog, scopeText } from '../components/RecipeDialogs'
import { AskSymbol } from '../components/ui/ask-symbols'

const fold = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase()
const FEATURED = ['whatsapp', 'figma', 'followup-email', 'client-week', 'decisions', 'tasks']
const INTRO_KEY = 'goma-recipes-intro-dismissed'
const introDismissed = () => { try { return localStorage.getItem(INTRO_KEY) === '1' } catch { return false } }
type Tab = 'discover' | 'mine'
type ScopeFilter = 'all' | 'meeting' | 'multiple'

function RecipeCard({ item, onOpen, featured = false }: { item: MeetingWorkflow; onOpen: (item: MeetingWorkflow) => void; featured?: boolean }) {
  const words = recipeLabels()
  return <button type="button" className={`recipe-card${featured ? ' recipe-card-featured' : ''}`} data-testid={`recipe-card-${item.id}`} onClick={() => onOpen(item)}>
    <RecipeCover item={item} />
    <span className="recipe-card-body">
      <strong>{workflowName(item)}</strong>
      {item.description && <span className="recipe-card-desc">{item.description}</span>}
      <span className="recipe-card-meta">
        <span className="recipe-badge"><AskSymbol name={item.scope === 'multiple' ? 'forum' : 'description'} size={13} />{scopeText(item)}</span>
        <span className="recipe-card-origin">{item.builtIn ? (item.customized ? words.edited : words.builtIn) : words.custom}</span>
      </span>
    </span>
  </button>
}

function RecipesLoading() {
  return <div className="recipes-grid" aria-hidden="true">{[0, 1, 2, 3, 4, 5].map(n => <div key={n} className="recipe-card recipe-card-loading"><span className="recipe-cover" /><span className="recipe-card-body"><span className="loading-bar" style={{ width: 120 }} /><span className="loading-bar" style={{ width: 180 }} /></span></div>)}</div>
}

/** Receitas: Descobrir and Minhas receitas, search and scope filter, Create, a recipe's detail, and the note templates */
export function Recipes({ go }: { go: (route: string) => void }) {
  useLanguage()
  const words = recipeLabels()
  const [workflows, setWorkflows] = useState<MeetingWorkflow[]>()
  const [failed, setFailed] = useState(false)
  const [tab, setTab] = useState<Tab>('discover')
  const [query, setQuery] = useState('')
  const [scope, setScope] = useState<ScopeFilter>('all')
  const [detail, setDetail] = useState<MeetingWorkflow>()
  const [editing, setEditing] = useState<MeetingWorkflow | 'new'>()
  const [templates, setTemplates] = useState(false)
  const [busy, setBusy] = useState(false)
  const [intro, setIntro] = useState(() => !introDismissed())
  const seq = useRef(0)
  const opener = useRef<HTMLElement | null>(null)
  const load = useCallback(async () => {
    const mine = ++seq.current
    try {
      const list = await window.yogurt.workflows.list()
      if (mine === seq.current) { setWorkflows(list); setFailed(false) }
    } catch { if (mine === seq.current) setFailed(true) }
  }, [])
  useEffect(() => { void load(); return () => { seq.current++ } }, [load])
  const remember = () => { opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null }
  const restoreFocus = () => requestAnimationFrame(() => opener.current?.focus({ preventScroll: true }))

  const recipes = useMemo(() => (workflows ?? []).filter(item => item.kind === 'action'), [workflows])
  const q = fold(query.trim())
  const matches = (item: MeetingWorkflow) => (scope === 'all' || item.scope === scope)
    && (!q || fold(`${workflowName(item)} ${item.description}`).includes(q))
  const mine = recipes.filter(item => item.customized)
  const filtered = (tab === 'mine' ? mine : recipes).filter(matches)
  const searching = !!q || scope !== 'all'
  const featured = useMemo(() => {
    const picked = FEATURED.map(id => recipes.find(item => item.id === id)).filter((item): item is MeetingWorkflow => !!item)
    return (picked.length >= 3 ? picked : recipes).slice(0, 4)
  }, [recipes])

  // what is in Featured is not repeated in the lists below it
  const rest = filtered.filter(item => !featured.some(f => f.id === item.id))
  const runInAsk = async (item: MeetingWorkflow) => {
    setBusy(true)
    try {
      const id = await window.yogurt.conversations.current([], true)
      const question = recipeQuestion({ name: workflowName(item), instruction: item.instruction })
      const sent = await window.yogurt.conversations.ask(id, question)
      if (!sent) throw new Error('Question was not saved')
      if (typeof sent !== 'string') await window.yogurt.conversations.draft(id, question)
      setDetail(undefined)
      go(`/chat/${typeof sent === 'string' ? sent : id}`)
    } catch (e) { console.error('Running a recipe in Ask failed', e); toasts.add({ title: words.runFailed }) }
    finally { setBusy(false) }
  }
  const duplicate = async (item: MeetingWorkflow) => {
    setBusy(true)
    try {
      const ok = await window.yogurt.workflows.save({ kind: item.kind, name: `${words.copyOf} ${workflowName(item)}`.slice(0, 80), instruction: item.instruction, description: item.description, scope: item.scope })
      if (!ok) throw new Error('Not saved')
      toasts.add({ title: words.duplicated }); setDetail(undefined); await load()
    } catch { toasts.add({ title: words.saveFailed }) } finally { setBusy(false) }
  }
  const removeItem = async (item: MeetingWorkflow) => {
    setBusy(true)
    try {
      if (!await window.yogurt.workflows.remove(item.id)) throw new Error('Not removed')
      setDetail(undefined); await load()
    } catch { toasts.add({ title: words.saveFailed }) } finally { setBusy(false) }
  }
  const open = (item: MeetingWorkflow) => { remember(); setDetail(item) }
  const section = (title: string, items: MeetingWorkflow[], testId: string, featuredRow = false) => !!items.length && <section className="recipes-section" data-testid={testId} aria-label={title}>
    <h2>{title}</h2>
    <div className={featuredRow ? 'recipes-row' : 'recipes-grid'}>{items.map(item => <RecipeCard key={item.id} item={item} onOpen={open} featured={featuredRow} />)}</div>
  </section>

  return <div data-testid="recipes-page" className="native-folder recipes-page">
    <div className="native-library recipes-library" tabIndex={-1}>
      <header className="recipes-head">
        <div>
          <h1>{words.title}</h1>
          <p>{words.subtitle}</p>
        </div>
        <div className="recipes-head-actions">
          <button type="button" className="recipe-btn" data-testid="recipes-templates" onClick={() => { remember(); setTemplates(true) }}><AskSymbol name="description" size={16} />{words.templates}</button>
          <button type="button" className="recipe-btn recipe-btn-primary" data-testid="recipes-create" disabled={!workflows} onClick={() => { remember(); setEditing('new') }}><AskSymbol name="add" size={16} />{words.create}</button>
        </div>
      </header>
      {intro && tab === 'discover' && <aside className="recipes-intro" data-testid="recipes-intro">
        <span className="recipes-intro-icon"><AskSymbol name="wand_stars" size={22} /></span>
        <div><strong>{words.whatTitle}</strong><p>{words.whatBody}</p></div>
        <button type="button" className="recipe-btn recipe-btn-text" onClick={() => { setIntro(false); try { localStorage.setItem(INTRO_KEY, '1') } catch { /* remembered for this window only */ } }}>{words.dismiss}</button>
      </aside>}
      <div className="recipes-toolbar">
        <div className="recipes-tabs" role="tablist" aria-label={words.title}>
          {(['discover', 'mine'] as const).map(key => <button key={key} type="button" role="tab" aria-selected={tab === key} data-testid={`recipes-tab-${key}`} onClick={() => setTab(key)}>
            <AskSymbol name={key === 'discover' ? 'public' : 'person'} size={16} />{key === 'discover' ? words.discover : words.mine}
          </button>)}
        </div>
        <div className="recipes-tools">
          <label className="recipe-search">
            <AskSymbol name="search" size={16} />
            <input type="search" data-testid="recipes-search" value={query} onChange={e => setQuery(e.target.value)} placeholder={words.search} aria-label={words.search} maxLength={120} />
          </label>
          <div className="recipes-filter" role="group" aria-label={words.filter}>
            {(['all', 'meeting', 'multiple'] as const).map(key => <button key={key} type="button" aria-pressed={scope === key} data-testid={`recipes-scope-${key}`} onClick={() => setScope(key)}>
              {key === 'all' ? words.all : key === 'meeting' ? words.one : words.several}</button>)}
          </div>
        </div>
      </div>
      {failed && !!workflows && <InlineError testId="recipes-read-error" retry={() => void load()}><span>{words.loadFailed}</span></InlineError>}
      {failed && !workflows ? <section className="empty-state recipes-state" data-testid="recipes-read-error" role="alert">
        <div className="empty-state-content">
          <div className="empty-tile"><AskSymbol name={navigator.onLine ? 'error' : 'cloud_off'} size={28} /></div>
          <h2>{words.loadFailed}</h2>
          {!navigator.onLine && <p>{words.offline}</p>}
          <button type="button" className="recipe-btn" onClick={() => void load()}><AskSymbol name="refresh" size={16} />{words.retry}</button>
        </div>
      </section> : <LoadingContent pending={!workflows} testId="recipes-loading" skeleton={<RecipesLoading />} className="library-load">
        {tab === 'mine' && !mine.length ? <section className="empty-state recipes-state" data-testid="recipes-mine-empty">
          <div className="empty-state-content">
            <div className="empty-tile"><AskSymbol name="wand_stars" size={28} /></div>
            <h2>{words.mineEmpty}</h2><p>{words.mineEmptyHint}</p>
            <button type="button" className="recipe-btn recipe-btn-primary" onClick={() => { remember(); setEditing('new') }}><AskSymbol name="add" size={16} />{words.create}</button>
          </div>
        </section> : !filtered.length ? <section className="empty-state recipes-state" data-testid="recipes-none" role="status">
          <div className="empty-state-content">
            <div className="empty-tile"><AskSymbol name="search" size={28} /></div>
            <h2>{words.noMatch}</h2>
            <button type="button" className="recipe-btn" onClick={() => { setQuery(''); setScope('all') }}>{words.clear}</button>
          </div>
        </section>
          : tab === 'mine' || searching ? section(tab === 'mine' ? words.mine : words.title, filtered, 'recipes-results')
            : <>
              {section(words.featured, featured, 'recipes-featured', true)}
              {section(words.across, rest.filter(item => item.scope === 'multiple'), 'recipes-across')}
              {section(words.inOne, rest.filter(item => item.scope === 'meeting'), 'recipes-one')}
              <section className="recipes-templates-row" data-testid="recipes-templates-row">
                <span className="recipes-intro-icon"><AskSymbol name="description" size={22} /></span>
                <div><strong>{words.templatesTitle}</strong><p>{words.templatesHint}</p></div>
                <button type="button" className="recipe-btn" onClick={() => { remember(); setTemplates(true) }}>{words.openTemplates}<AskSymbol name="chevron_right" size={16} /></button>
              </section>
            </>}
      </LoadingContent>}
    </div>
    {detail && !editing && <RecipeDetailDialog item={detail} busy={busy} onRun={() => void runInAsk(detail)} onDuplicate={() => void duplicate(detail)}
      onEdit={() => setEditing(detail)} onRemove={() => void removeItem(detail)} onClose={() => { setDetail(undefined); restoreFocus() }} />}
    {editing && <RecipeEditorDialog item={editing} kind="action" onClose={() => { setEditing(undefined); if (!detail) restoreFocus() }}
      onSaved={async () => { setEditing(undefined); setDetail(undefined); toasts.add({ title: words.saved }); await load() }} />}
    {templates && <TemplatesDialog workflows={workflows} failed={failed} retry={() => void load()} onChange={load} onClose={() => { setTemplates(false); restoreFocus() }} />}
  </div>
}
