import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { avatarFor } from '@/lib/avatar'
import { symbolIcon } from '@/components/ui/material-symbol'
import { InlineError } from '../components/InlineError'
import { LoadingContent } from '../components/LoadingContent'
import { toasts } from '../components/TrashToast'
import { StarFilled } from '../components/MeetingRow'
import { LibraryEmpty, MeetingListLoading, PastNotes, usePastNotes } from './Home'
import { Search } from '../components/Icons'
import { useDay, dayLabel } from '../dates'
import { useLanguage } from '../i18n'
import { directoryLabels } from '../directoryLabels'
import { sysLabels } from '../sysLabels'
import { companyLabel } from '../../../shared/people'
import type { ContextChip } from '../../../shared/askContext'
import type { DirectoryCompany, DirectoryPerson } from '../../../shared/directory'
import type { MeetingCard } from '../../../shared/types'
import type { ProjectTaskInFolder } from '../../../shared/projectTasks'

const PeopleIcon = symbolIcon('group'), CompanyIcon = symbolIcon('domain'), AskIcon = symbolIcon('forum')

/** Reads once, again on any meeting change; null from main: it is gone */
function useRead<T>(read: () => Promise<T>, deps: unknown[]) {
  const [value, setValue] = useState<T>()
  const [failed, setFailed] = useState(false)
  const seq = useRef(0)
  const load = useCallback(() => {
    const mine = ++seq.current
    read().then(v => { if (mine === seq.current) { setFailed(false); setValue(v) } }, () => { if (mine === seq.current) setFailed(true) })
  }, deps)
  useEffect(() => {
    setValue(undefined); load()
    let timer: ReturnType<typeof setTimeout> | undefined
    const off = window.yogurt.meetings.onChange(() => { clearTimeout(timer); timer = setTimeout(load, 150) })
    return () => { off(); clearTimeout(timer); seq.current++ }
  }, [load])
  return { value, failed, retry: load }
}

/** Opens Ask on a conversation reading only these meetings */
function useAsk(go: (route: string) => void) {
  return (chip: ContextChip) => void window.yogurt.conversations.current([chip]).then(id => go(`/chat/${id}`))
    .catch(() => toasts.add({ title: directoryLabels().askFailed }))
}

const fold = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase()
const lastWhen = (at: number) => dayLabel(at).toLocaleLowerCase()

function ListLoading() {
  return <ul className="directory-list">{[120, 90, 140, 100].map((w, i) => <li key={i} className="native-meeting-row"><div className="native-meeting-card"><span className="native-meeting-link">
    <span className="meeting-content"><span className="meeting-identity" /><span className="meeting-description"><strong><span className="loading-bar" style={{ width: w }} /></strong><span><span className="loading-bar" style={{ width: 80 }} /></span></span></span>
    <span className="meeting-meta"><span className="loading-bar" style={{ width: 45 }} /></span></span></div></li>)}</ul>
}

function SearchField({ value, onChange, label }: { value: string; onChange: (v: string) => void; label: string }) {
  return <label className="directory-search">
    <Search size={14} aria-hidden="true" />
    <input type="search" data-testid="directory-search" value={value} onChange={e => onChange(e.target.value)} placeholder={label} aria-label={label} maxLength={200} />
  </label>
}

export function PersonRow({ person, open }: { person: DirectoryPerson; open: (key: string) => void }) {
  const label = directoryLabels()
  const company = person.domain ? companyLabel(person.domain) : null
  return <li className="native-meeting-row" data-testid="person-row"><div className="native-meeting-card">
    <button className="native-meeting-link" onClick={() => open(person.key)}>
      <span className="meeting-content">
        <span className="meeting-identity" aria-hidden="true"><span className="meeting-faces" data-count={1}><img src={avatarFor(person.name || person.email || '')} alt="" /></span></span>
        <span className="meeting-description"><strong>{person.name || person.email}</strong>
          <span>{[company, person.email ?? label.noEmail].filter(Boolean).join(', ')}</span></span>
      </span>
      <span className="meeting-meta">{sysLabels().countAndLast(label.meetingCount(person.meetings), lastWhen(person.lastMet))}</span>
    </button>
  </div></li>
}

function CompanyRow({ company, open }: { company: DirectoryCompany; open: (domain: string) => void }) {
  const label = directoryLabels()
  return <li className="native-meeting-row" data-testid="company-row"><div className="native-meeting-card">
    <button className="native-meeting-link" onClick={() => open(company.domain)}>
      <span className="meeting-content">
        <span className="meeting-identity directory-company-tile" aria-hidden="true"><CompanyIcon size={16} /></span>
        <span className="meeting-description"><strong>{company.label}</strong><span>{company.domain}, {label.peopleCount(company.people)}</span></span>
      </span>
      <span className="meeting-meta">{sysLabels().countAndLast(label.meetingCount(company.meetings), lastWhen(company.lastMet))}</span>
    </button>
  </div></li>
}

/** Favorites: the starred meetings, newest first, as on Meetings */
export function Favorites({ open, openFolder }: { open: (id: string) => void; openFolder: (id: string) => void }) {
  const past = usePastNotes(undefined, { starred: true })
  const day = useDay()
  const label = directoryLabels()
  return <div data-testid="favorites-page" className="native-folder">
    <div className="native-library" ref={past.setRoot} tabIndex={-1}>
      <div className="library-page-heading"><div><h1>{label.favorites}</h1><p className="list-page-sub">{label.favoritesSub}</p></div></div>
      {past.failed && !!past.cards?.length && <InlineError testId="meetings-read-error" retry={past.retry} />}
      <LoadingContent pending={!past.cards && !past.failed} testId="meetings-loading" skeleton={<MeetingListLoading />} className="library-load">
        {past.cards?.length ? <PastNotes cards={past.cards} day={day} more={past.more} sentinel={past.setSentinel} onOpen={open} openFolder={openFolder} />
          : <LibraryEmpty testId="favorites-empty" icon={<StarFilled size={28} aria-hidden="true" />} title={label.favoritesEmpty} description={label.favoritesEmptyHint} retry={past.failed ? past.retry : undefined}>
            <button type="button" className="workspace-button primary" data-testid="favorites-empty-action" onClick={() => window.yogurt.nav.go('/')}>{sysLabels().seeMeetings}</button>
          </LibraryEmpty>}
      </LoadingContent>
    </div>
  </div>
}

/** People: everyone met, most recently met first, with a search box */
export function PeopleList({ go }: { go: (route: string) => void }) {
  useLanguage()
  const label = directoryLabels()
  const { value: people, failed, retry } = useRead(() => window.yogurt.people.list(), [])
  const [query, setQuery] = useState('')
  const shown = useMemo(() => {
    const q = fold(query.trim())
    return !q ? people : people?.filter(p => fold([p.name, p.email ?? '', p.domain ?? '', p.domain ? companyLabel(p.domain) : ''].join(' ')).includes(q))
  }, [people, query])
  return <div data-testid="people-page" className="native-folder">
    <div className="native-library" tabIndex={-1}>
      <div className="library-page-heading justify-between flex-wrap"><div><h1>{label.people}</h1><p className="list-page-sub">{label.peopleSub}</p></div>
        {!!people?.length && <SearchField value={query} onChange={setQuery} label={label.searchPeople} />}</div>
      {failed && !!people?.length && <InlineError testId="people-read-error" retry={retry} />}
      <LoadingContent pending={!people && !failed} testId="people-loading" skeleton={<ListLoading />} className="library-load">
        {!people?.length ? <LibraryEmpty testId="people-empty" icon={<PeopleIcon size={28} aria-hidden="true" />} title={label.peopleEmpty} description={label.peopleEmptyHint} retry={failed ? retry : undefined}>
            <button type="button" className="workspace-button primary" data-testid="people-empty-action" onClick={() => go('/connections')}>{sysLabels().connectCalendar}</button>
          </LibraryEmpty>
          : !shown?.length ? <p className="directory-none" role="status">{label.noMatch}</p>
          : <ul className="directory-list" aria-label={label.people}>{shown.map(p => <PersonRow key={p.key} person={p} open={key => go(`/people/${key}`)} />)}</ul>}
      </LoadingContent>
    </div>
  </div>
}

/** Companies: email domains of the people met, personal providers left out */
export function CompanyList({ go }: { go: (route: string) => void }) {
  useLanguage()
  const label = directoryLabels()
  const { value: companies, failed, retry } = useRead(() => window.yogurt.companies.list(), [])
  const [query, setQuery] = useState('')
  const shown = useMemo(() => {
    const q = fold(query.trim())
    return !q ? companies : companies?.filter(c => fold(`${c.label} ${c.domain}`).includes(q))
  }, [companies, query])
  return <div data-testid="companies-page" className="native-folder">
    <div className="native-library" tabIndex={-1}>
      <div className="library-page-heading justify-between flex-wrap"><div><h1>{label.companies}</h1><p className="list-page-sub">{label.companiesSub}</p></div>
        {!!companies?.length && <SearchField value={query} onChange={setQuery} label={label.searchCompanies} />}</div>
      {failed && !!companies?.length && <InlineError testId="companies-read-error" retry={retry} />}
      <LoadingContent pending={!companies && !failed} testId="companies-loading" skeleton={<ListLoading />} className="library-load">
        {!companies?.length ? <LibraryEmpty testId="companies-empty" icon={<CompanyIcon size={28} aria-hidden="true" />} title={label.companiesEmpty} description={label.companiesEmptyHint} retry={failed ? retry : undefined}>
            <button type="button" className="workspace-button primary" data-testid="companies-empty-action" onClick={() => go('/connections')}>{sysLabels().connectCalendar}</button>
          </LibraryEmpty>
          : !shown?.length ? <p className="directory-none" role="status">{label.noMatch}</p>
          : <ul className="directory-list" aria-label={label.companies}>{shown.map(c => <CompanyRow key={c.domain} company={c} open={domain => go(`/companies/${domain}`)} />)}</ul>}
      </LoadingContent>
    </div>
  </div>
}

function Meetings({ cards, open, openFolder }: { cards: MeetingCard[]; open: (id: string) => void; openFolder: (id: string) => void }) {
  const day = useDay()
  return <section className="directory-section"><h2>{directoryLabels().meetingsWith}</h2>
    <PastNotes cards={cards} day={day} more={false} sentinel={() => {}} onOpen={open} openFolder={openFolder} /></section>
}

function Tasks({ tasks, openFolder }: { tasks: ProjectTaskInFolder[]; openFolder: (id: string) => void }) {
  const label = directoryLabels()
  return <section className="directory-section" data-testid="person-tasks"><h2>{label.openTasks}</h2>
    <ul className="directory-list">{tasks.map(task => <li key={task.id} className="native-meeting-row"><div className="native-meeting-card">
      <button className="native-meeting-link" onClick={() => openFolder(task.folderId)}>
        <span className="meeting-content"><span className="meeting-description"><strong>{task.title}</strong>
          <span>{[task.owner, label.inFolder(task.folderName)].filter(Boolean).join(', ')}</span></span></span>
        <span className="meeting-meta"><time>{task.due}</time></span>
      </button></div></li>)}</ul></section>
}

/** One person: who they are, their company, open tasks naming them and every meeting with them */
export function PersonPage({ personKey, go, open }: { personKey: string; go: (route: string) => void; open: (id: string) => void }) {
  useLanguage()
  const label = directoryLabels()
  const { value, failed, retry } = useRead(() => window.yogurt.people.get(personKey), [personKey])
  const ask = useAsk(go)
  const person = value?.person
  return <div data-testid="person-page" className="native-folder">
    <div className="native-library" tabIndex={-1}>
      <LoadingContent pending={value === undefined && !failed} testId="person-loading" skeleton={<MeetingListLoading />} className="library-load">
        {failed ? <InlineError testId="person-read-error" retry={retry} /> : !value || !person ? <LibraryEmpty testId="person-gone" icon={<PeopleIcon size={28} aria-hidden="true" />} title={label.people} description={label.personGone} /> : <>
          <header className="directory-header">
            <img className="directory-avatar" src={avatarFor(person.name || person.email || '')} alt="" />
            <div className="directory-heading">
              <h1 data-testid="person-name">{person.name || person.email}</h1>
              <p>{person.domain ? <><button className="directory-link" data-testid="person-company" onClick={() => go(`/companies/${person.domain}`)}>{companyLabel(person.domain)}</button>, </> : ''}{person.email ?? label.noEmail}{!person.domain && person.email ? ` (${label.personal.toLocaleLowerCase()})` : ''}</p>
              <p className="directory-counts">{sysLabels().countAndLast(label.meetingCount(person.meetings), lastWhen(person.lastMet))}.</p>
            </div>
            <button className="workspace-button" data-testid="person-ask" onClick={() => ask({ kind: 'person', id: person.key })}><AskIcon size={14} aria-hidden="true" />{label.askPerson}</button>
          </header>
          {value.tasks.length > 0 && <Tasks tasks={value.tasks} openFolder={id => go(`/folder/${id}`)} />}
          <Meetings cards={value.meetings} open={open} openFolder={id => go(`/folder/${id}`)} />
        </>}
      </LoadingContent>
    </div>
  </div>
}

/** One company: the people met from it and its meetings */
export function CompanyPage({ domain, go, open }: { domain: string; go: (route: string) => void; open: (id: string) => void }) {
  useLanguage()
  const label = directoryLabels()
  const { value, failed, retry } = useRead(() => window.yogurt.companies.get(domain), [domain])
  const ask = useAsk(go)
  const company = value?.company
  return <div data-testid="company-page" className="native-folder">
    <div className="native-library" tabIndex={-1}>
      <LoadingContent pending={value === undefined && !failed} testId="company-loading" skeleton={<MeetingListLoading />} className="library-load">
        {failed ? <InlineError testId="company-read-error" retry={retry} /> : !value || !company ? <LibraryEmpty testId="company-gone" icon={<CompanyIcon size={28} aria-hidden="true" />} title={label.companies} description={label.companyGone} /> : <>
          <header className="directory-header">
            <span className="directory-avatar directory-company-tile" aria-hidden="true"><CompanyIcon size={28} /></span>
            <div className="directory-heading">
              <h1 data-testid="company-name">{company.label}</h1>
              <p>{company.domain}</p>
              <p className="directory-counts">{label.peopleCount(company.people)}. {sysLabels().countAndLast(label.meetingCount(company.meetings), lastWhen(company.lastMet))}.</p>
            </div>
            <button className="workspace-button" data-testid="company-ask" onClick={() => ask({ kind: 'company', id: company.domain })}><AskIcon size={14} aria-hidden="true" />{label.askCompany}</button>
          </header>
          <section className="directory-section"><h2>{label.peopleAt}</h2>
            <ul className="directory-list">{value.people.map(p => <PersonRow key={p.key} person={p} open={key => go(`/people/${key}`)} />)}</ul></section>
          <Meetings cards={value.meetings} open={open} openFolder={id => go(`/folder/${id}`)} />
        </>}
      </LoadingContent>
    </div>
  </div>
}
