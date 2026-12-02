import { InlineError, ReadError } from '../components/InlineError'
import { avatarFor } from '@/lib/avatar'
import { transcriptionLabel } from '../../../shared/transcription'
import { LoadingContent } from '../components/LoadingContent'
import { StartRecording } from '../components/StartRecording'
import { Mic, Search, AskBubble, SidebarToggle, Check, Circle, FileText } from '../components/Icons'
import { createPortal } from 'react-dom'
import { readAgendaOpen, saveAgendaOpen } from '../agenda'
import { useCallback, useEffect, useLayoutEffect, useMemo, useReducer, useRef, useState, type ReactNode } from 'react'
import type { MeetingCard } from '../../../shared/types'
import { useScrollMemory } from '../useScrollMemory'
import { loadUpTo } from '../paging'
import { useMeetingDateJump } from '../meetingDateJump'
import { t } from '../../../shared/i18n'
import { dayLabel, daysAgo, timeOf, useDay } from '../dates'
import { useLanguage } from '../i18n'
import { moveMeetingsToTrash, toasts } from '../components/TrashToast'
import { readMeetingRows, useMeetingRowMotion } from '../meetingRowMotion'
import { MeetingRow, StarFilled } from '../components/MeetingRow'
import { ProcessingChip } from '../components/ProcessingStatus'
import { useProcessing } from '../useProcessing'
import { fallbackStatus } from '../../../shared/processingStatus'
import { directoryLabels } from '../directoryLabels'
import { FolderChip } from '../components/FolderPicker'
import { Agenda } from '../components/Agenda'
import { MEETING_DRAG } from '../folders'
import { command, keys, onMac } from '../keys'
import { emptySelection, meetingSelection, meetingTargets, selectsMeeting } from '../meetingSelection'
import { MeetingSelectionBar } from '../components/MeetingSelectionBar'
import { peopleSummary, useMyName } from '../components/People'
import { DayAhead, aheadToday, lineDuration, tapeLength, useNow, useOnline, type Coming } from '../components/UpcomingMeetings'
import { fill, shellLabels } from '../shellLabels'
import { language } from '../../../shared/i18n'
import { shellIcon } from '@/components/ui/shell-symbols'
import type { CalEvent } from '../../../shared/types'

const ArrowUp = shellIcon('arrow_upward'), TaskIcon = shellIcon('check_circle')

const PAGE = 40
const loadedCounts = new Map<string, number>()

const agendaChosen = () => { try { return window.localStorage.getItem('home.agendaOpen') !== null } catch { return false } }

/** The workspace, backed by the existing meeting and calendar bridge. */
export function Home({ open, openSearch, openAsk, openFolder, agendaJump, searching }: { open: (id: string) => void; openSearch: () => void; openAsk: () => void; openFolder?: (id: string) => void; agendaJump?: { at: number }; searching?: boolean }) {
  const past = usePastNotes()
  const day = useDay()
  const recording = past.cards?.find((c) => c.state === 'recording')
  const [calendarRevision, setCalendarRevision] = useState(0)
  const start = async (eventId: string | null, join?: string) => {
    toasts.close('home-message')
    const r = await window.yogurt.meetings.start(eventId).catch(() => ({ error: 'failed' as const }))
    if (!('error' in r)) { if (join) window.open(join, '_blank', 'noopener'); return }
    if (r.error === 'gone') setCalendarRevision((revision) => revision + 1)
    toasts.add({ id: 'home-message', data: { testId: 'home-message' }, title: r.error === 'gone' ? t('That meeting is no longer on your calendar.') : t("Goma couldn't start the notes. Try again in a moment.") })
  }
  const [emptyActions, setEmptyActions] = useState<HTMLDivElement | null>(null)
  const calendar = window.yogurt.capabilities.calendar
  const [coming, setComing] = useState<Coming>()
  const online = useOnline()
  const refreshComing = useRef<() => void>(() => {})
  useEffect(() => {
    if (!calendar) return
    let request = 0
    const refresh = async () => {
      const current = ++request
      const result = await window.yogurt.calendar.comingUp().catch(() => 'error' as const)
      if (request !== current) return
      setComing(result)
    }
    refreshComing.current = () => { setComing(undefined); void refresh() }
    const calendarChanged = window.yogurt.calendar.onChange(() => { void refresh() })
    const meetingsChanged = window.yogurt.meetings.onChange(refresh)
    const timer = setInterval(refresh, 60_000)
    void refresh()
    return () => { request++; clearInterval(timer); calendarChanged(); meetingsChanged() }
  }, [calendar, calendarRevision])
  const prepareEvent = async (event: CalEvent) => {
    const r = await window.yogurt.meetings.prepare(event.id, event.start).catch(() => ({ error: 'failed' as const }))
    if ('error' in r) { toasts.add({ id: 'home-message', data: { testId: 'home-message' }, title: t("Goma couldn't start the notes. Try again in a moment.") }); return }
    open(r.id)
  }
  // the day line already carries today: on a narrow window the Agenda panel starts closed until the person opens it
  const [agendaOpen, setAgendaOpen] = useState(() => agendaChosen() ? readAgendaOpen() : !(window.innerWidth < 1000))
  const [listReady, setListReady] = useState(false)
  useMeetingDateJump(agendaJump, past, listReady && !searching)
  const [agendaMotion, setAgendaMotion] = useState(false)
  const [toolbar, setToolbar] = useState<HTMLElement | null>(null)
  const toggle = useRef<HTMLButtonElement>(null)
  const panel = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => { setToolbar(document.getElementById('workspace-agenda-actions')) }, [])
  useLayoutEffect(() => {
    // An explicit Go to date opens this visit without changing the saved preference.
    if (agendaJump) { setAgendaMotion(false); setAgendaOpen(true) }
  }, [agendaJump])
  useEffect(() => {
    if (!agendaMotion) return
    const timer = setTimeout(() => setAgendaMotion(false), 200)
    return () => clearTimeout(timer)
  }, [agendaOpen, agendaMotion])
  const toggleAgenda = (pointer: boolean) => {
    if (panel.current?.contains(document.activeElement)) toggle.current?.focus({ preventScroll: true })
    setAgendaMotion(pointer && !window.matchMedia('(prefers-reduced-motion: reduce)').matches)
    setAgendaOpen(!agendaOpen)
    saveAgendaOpen(!agendaOpen)
  }
  const label = agendaOpen ? t('Hide Agenda') : t('Show Agenda')
  const me = useMyName()
  const tasks = useOpenTasks()
  const now = useNow()
  const L = shellLabels()
  const recordedToday = past.cards?.filter(c => new Date(c.startedAt).toDateString() === day && (c.state === 'done' || c.state === 'stopped')).length ?? 0
  const takenToday = new Set(past.cards?.flatMap(c => c.eventId && c.state !== 'prepared' && new Date(c.startedAt).toDateString() === day ? [c.eventId] : []))
  const ahead = calendar ? aheadToday(coming, now, takenToday).length : 0
  const dateLine = new Date(now).toLocaleDateString(language(), { weekday: 'long', day: 'numeric', month: 'long' })
  const summary = [recordedToday ? fill(recordedToday === 1 ? L.lineRecorded1 : L.lineRecorded, { n: recordedToday }) : past.cards ? L.lineNothingYet : '',
    ahead ? fill(ahead === 1 ? L.lineAhead1 : L.lineAhead, { n: ahead }) : ''].filter(Boolean).join(', ')
  const line: DayLine = {
    tasks,
    ahead: (prepared, taken) => <DayAhead taken={taken} calendar={calendar} coming={coming} recording={recording} online={online} me={me} prepared={prepared} onStart={start} onPrepare={prepareEvent} onRetry={() => refreshComing.current()}
      onConnect={() => void window.yogurt.calendar.connect().then(() => refreshComing.current(), () => refreshComing.current())} />,
  }
  return <div data-testid="home" className={calendar ? 'native-home' : 'native-home no-agenda'} data-agenda-open={calendar && agendaOpen} data-agenda-motion={agendaMotion}>
    {calendar && toolbar && createPortal(<button ref={toggle} id="home-agenda-toggle" className="ghost-btn workspace-icon agenda-toggle no-drag"
      aria-label={label} aria-expanded={agendaOpen} aria-controls="home-agenda" aria-keyshortcuts={onMac() ? 'Control+Meta+A' : 'Control+Shift+A'}
      title={`${label} (${keys('⌃⌘A')})`} data-agenda-motion={agendaMotion} onClick={e => toggleAgenda(e.detail > 0)}>
      <SidebarToggle className="flex-none -scale-x-100 rtl:scale-x-100" size={16} aria-hidden="true" />
    </button>, toolbar)}
    <StartRecording testId="new-note" emptyActions={emptyActions} onGone={() => setCalendarRevision(revision => revision + 1)} />
    <div className="native-library" ref={past.setRoot} tabIndex={-1}>
      <div className="library-page-heading justify-between">
        <div className="home-title"><h1>{t('Your meetings')}</h1>
          <p className="home-day-summary" data-testid="home-day-summary"><span className="home-day-date">{dateLine}</span>{summary && <span>{summary}.</span>}</p></div>
        <button className="ghost-btn home-search" onClick={openSearch} aria-haspopup="dialog" title={`${t('Search meetings')} (${keys('⌘K')})`}>
          <Search size={16} aria-hidden="true" />{t('Search meetings')}
        </button>
      </div>
      {past.failed && !!past.cards?.length && <InlineError testId="meetings-read-error" retry={past.retry} />}
      <LoadingContent pending={!past.cards && !past.failed} onReady={() => setListReady(true)}
        testId="meetings-loading" skeleton={<MeetingListLoading line />} className="library-load">
        {past.cards && (past.cards.length > 0 || calendar) && <PastNotes cards={past.cards} day={day} more={past.more} sentinel={past.setSentinel}
          onOpen={open} openFolder={openFolder} line={line} />}
        {!past.cards?.length &&
          <LibraryEmpty testId="past-empty" icon={<FileText size={28} aria-hidden="true" />} title={t('Your notes will show up here')}
            description={t('Your summary appears after you stop recording.')} retry={past.failed ? past.retry : undefined}>
            <div ref={setEmptyActions} />
          </LibraryEmpty>}
      </LoadingContent>
      <div className="home-ask-dock">
        <button type="button" className="home-ask" data-testid="home-ask" onClick={openAsk} aria-label={t('Ask about your meetings')}>
          <AskBubble size={18} aria-hidden="true" /><span className="home-ask-text">{shellLabels().askPlaceholder}</span>
          <kbd>{keys('⌘J')}</kbd><span className="home-ask-send" aria-hidden="true"><ArrowUp size={16} /></span>
        </button>
      </div>
    </div>
    {calendar && <div ref={panel} id="home-agenda" className="home-agenda-panel" inert={!agendaOpen}>
      {(agendaOpen || agendaMotion) && <Agenda revision={calendarRevision} recording={recording} onStart={start} onOpen={open} jumpTo={agendaJump} />}
    </div>}
  </div>
}

export function LibraryEmpty({ testId, icon, title, description, retry, children }: {
  testId: string; icon: ReactNode; title: string; description: string; retry?: () => void; children?: ReactNode
}) {
  if (retry) return <ReadError testId="meetings-read-error" retry={retry} className="library-empty" />
  return <section data-testid={testId} className="library-empty empty-state">
    <div className="empty-state-content">
      <div className="empty-tile">{icon}</div>
      <h2>{title}</h2>
      <p>{description}</p>
      {children}
    </div>
  </section>
}

/**
 * Past notes a page at a time: the next page loads as the end of the list comes near. Any change to a meeting
 * reloads what is already shown (one query, however far down the person scrolled). folder: only its meetings (a
 * folder's page), which also follow every change to folders.
 */
export function usePastNotes(folder?: string, o: { /** only favorites (the Favorites page) */ starred?: boolean } = {}) {
  const starred = o.starred === true
  const [cards, setCards] = useState<MeetingCard[]>()
  const [more, setMore] = useState(false)
  const [failed, setFailed] = useState<'list' | 'page'>()
  const [root, setRoot] = useState<HTMLDivElement | null>(null)
  const [sentinel, setSentinel] = useState<HTMLDivElement | null>(null)
  const memoryKey = folder ? `folder/${folder}` : starred ? 'favorites' : 'meetings'
  const scroll = useScrollMemory<HTMLDivElement>(memoryKey, !!cards)
  const animateRows = useMeetingRowMotion(scroll, memoryKey)
  const attachRoot = useCallback((el: HTMLDivElement | null) => { scroll.current = el; setRoot(el) }, [scroll])
  const shown = useRef(loadedCounts.get(memoryKey) ?? 0)
  const loading = useRef(false)
  const seq = useRef(0)

  const reload = useCallback(() => {
    const mine = ++seq.current
    loading.current = true
    // however far down the person scrolled, in steps (one call to main is capped)
    void readMeetingRows(() => loadUpTo((o) => window.yogurt.meetings.cards({ ...o, ...(folder ? { folder } : {}), ...(starred ? { starred } : {}) }), shown.current, PAGE)).then(({ cards: list, more }) => {
      if (mine !== seq.current) return
      loading.current = false
      setFailed(undefined)
      animateRows(list)
      shown.current = list.length; loadedCounts.set(memoryKey, list.length); setCards(list); setMore(more)
    }).catch(() => { if (mine === seq.current) { loading.current = false; setFailed('list') } })
  }, [folder, starred, animateRows])
  useEffect(() => {
    reload()
    let timer: ReturnType<typeof setTimeout> | undefined
    // notes being written change meetings often: one reload for a burst
    const later = () => { clearTimeout(timer); timer = setTimeout(reload, 150) }
    const off = window.yogurt.meetings.onChange(later)
    const offFolders = window.yogurt.folders.onChange(later)
    return () => { off(); offFolders(); clearTimeout(timer); seq.current++ }
  }, [reload, folder, starred])

  const next = useCallback(() => {
    if (loading.current || !cards?.length) return
    loading.current = true
    const last = cards[cards.length - 1]
    const mine = seq.current
    void window.yogurt.meetings.cards({ limit: PAGE, before: { at: last.startedAt, id: last.id }, ...(folder ? { folder } : {}), ...(starred ? { starred } : {}) }).then((page) => {
      if (mine !== seq.current) return
      loading.current = false
      setFailed(undefined)
      setCards((cur) => {
        const have = new Set(cur?.map((c) => c.id))
        const all = [...(cur ?? []), ...page.filter((c) => !have.has(c.id))]
        shown.current = all.length; loadedCounts.set(memoryKey, all.length)
        return all
      })
      setMore(page.length === PAGE)
    }).catch(() => { if (mine === seq.current) { loading.current = false; setFailed('page') } })
  }, [cards, folder, starred])

  useEffect(() => {
    if (!sentinel || !root || !more) return
    const io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) next() }, { root, rootMargin: '800px 0px' })
    io.observe(sentinel)
    return () => io.disconnect()
  }, [sentinel, root, more, next])

  return { cards, root, more, next, failed, retry: failed === 'page' ? next : reload, setRoot: attachRoot, setSentinel }
}

/**
 * Início as the day line (docs/design/goma-v5.md): today's group is a vertical tape, earliest first, and ends with what
 * `ahead` gives (the "agora" marker and the calendar's meetings still to come); every row leads with its time.
 */
export type DayLine = {
  /** open tasks that came out of each meeting, by meeting id */
  tasks: Map<string, number>
  /** prepared: rows of today's notes dated after now, which belong after the marker */
  ahead: (prepared: ReactNode, taken: Set<string>) => ReactNode
}
/** How many open tasks each meeting left, from the folders' task lists (one read, again when meetings or folders change) */
function useOpenTasks(): Map<string, number> {
  const [tasks, setTasks] = useState(() => new Map<string, number>())
  useEffect(() => {
    let live = true, timer: ReturnType<typeof setTimeout> | undefined
    const read = () => void window.yogurt.folders.allProjectTasks().then(list => {
      if (!live) return
      const counts = new Map<string, number>()
      for (const task of list) if (task.status !== 'done' && task.source?.meetingId) counts.set(task.source.meetingId, (counts.get(task.source.meetingId) ?? 0) + 1)
      setTasks(counts)
    }, () => {})
    const later = () => { clearTimeout(timer); timer = setTimeout(read, 300) }
    read()
    const off = window.yogurt.meetings.onChange(later), offFolders = window.yogurt.folders.onChange(later)
    return () => { live = false; clearTimeout(timer); off(); offFolders() }
  }, [])
  return tasks
}
const longDate = (at: number) => new Date(at).toLocaleDateString(language(), { weekday: 'long', day: 'numeric', month: 'long' })

/** Delete on a row moves the meeting to the Trash at once (Undo in the note at the bottom) */
export function PastNotes({ cards, day, more, sentinel, onOpen, openFolder, showFolders = true, loading = false, line }: { /** Início: the day line and time-led rows */ line?: DayLine | true; loading?: boolean; cards: MeetingCard[]; day: string; more: boolean; sentinel: (el: HTMLDivElement | null) => void; onOpen: (id: string) => void; openFolder?: (id: string) => void; showFolders?: boolean }) {
  const lang = useLanguage()
  const me = useMyName()
  const [selection, select] = useReducer(meetingSelection, emptySelection)
  const [busy, setBusy] = useState(false)
  const pending = useRef(false), list = useRef<HTMLElement>(null)
  const visible = useMemo(() => cards.map(card => card.id), [cards])
  const memberships = useMemo(() => Object.fromEntries(cards.map(card => [card.id, (card.folders ?? []).map(folder => folder.id)])), [cards])
  const selected = selection.ids.filter(id => visible.includes(id))
  useEffect(() => { select({ type: 'prune', visible }) }, [visible])
  useEffect(() => {
    if (!selected.length) return
    const escape = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented || (e.target instanceof Element && e.target.closest('input,textarea,[contenteditable=true],[role="menu"],dialog,[role="dialog"]'))) return
      e.preventDefault(); select({ type: 'clear' })
    }
    window.addEventListener('keydown', escape)
    return () => window.removeEventListener('keydown', escape)
  }, [selected.length > 0])
  const trash = async (ids: string[]) => {
    if (pending.current) return
    pending.current = true; setBusy(true)
    const keyboard = !!document.activeElement?.matches(':focus-visible')
    try {
      const done = await moveMeetingsToTrash(ids, undefined, selected.includes(ids[0]))
      select({ type: 'remove', ids: done })
      if (keyboard) {
        const next = Array.from(list.current?.querySelectorAll<HTMLButtonElement>('.native-meeting-link') ?? []).find(row => !done.includes(row.dataset.meetingId!))
        const target = next ?? list.current?.closest<HTMLElement>('.native-library')
        target?.focus()
      }
    } finally { pending.current = false; setBusy(false) }
  }
  const tape = line && line !== true ? line : undefined
  const days = useMemo(() => {
    const out: Array<{ key: string; label: string; at: number; cards: MeetingCard[] }> = []
    for (const c of cards) {
      const key = new Date(c.startedAt).toDateString()
      if (out.at(-1)?.key === key) out.at(-1)!.cards.push(c)
      else out.push({ key, label: dayLabel(c.startedAt, { weekday: true }), at: c.startedAt, cards: [c] })
    }
    // the day line is there every day, recorded meetings or not
    if (tape && out[0]?.key !== day) out.unshift({ key: day, label: t('Today'), at: Date.now(), cards: [] })
    return out
  }, [cards, day, lang, !!tape])
  const now = useNow()
  const row = (meeting: MeetingCard, today: boolean) => <MeetingRow key={meeting.id} id={meeting.id} recording={meeting.state === 'recording'} starred={!!meeting.starred} selected={selected.includes(meeting.id)} targets={meetingTargets(selected, meeting.id)} memberships={memberships} busy={busy}
    onSelect={() => select({ type: 'select', id: meeting.id, visible })} onTrash={ids => void trash(ids)}
    onClick={e => {
      if (selectsMeeting(selected.length, command(e), e.shiftKey)) {
        e.preventDefault(); e.stopPropagation(); select({ type: e.shiftKey ? 'range' : 'toggle', id: meeting.id, visible })
      }
    }}>
    {(openFolders, more) => <PastCard more={more} c={meeting} onOpen={onOpen} openFolder={openFolder} openFolders={openFolders} me={me} selected={selected.includes(meeting.id)} dragIds={meetingTargets(selected, meeting.id)} showFolders={showFolders}
      timed={!!line} tape={today} tasks={today ? tape?.tasks.get(meeting.id) : undefined} />}
  </MeetingRow>
  return <section ref={list} aria-label={t('Saved meetings')} data-selecting={selected.length > 0} onKeyDown={e => {
    if (!list.current?.contains(e.target as Node) || (e.target as HTMLElement).closest('input,textarea,[contenteditable=true],[role="menu"]')) return
    if (command(e) && e.key.toLowerCase() === 'a' && !e.altKey && !e.shiftKey) { e.preventDefault(); select({ type: 'all', visible }) }
    else if (e.key === 'Escape') { e.preventDefault(); select({ type: 'clear' }) }
  }}>
    {days.map((group, n) => {
      // today on Início: a tape read downwards, the morning first, then "agora", then what is still to come
      if (tape && !loading && group.key === day) {
        const sorted = [...group.cards].reverse()
        const done = sorted.filter(c => c.startedAt <= now || c.state === 'recording'), prepared = sorted.filter(c => !done.includes(c))
        return <div className="native-meeting-day day-line" data-testid="day-line" key={group.key}>
          <h2 data-row-heading={group.key} data-testid={group.cards.length ? 'past-day' : undefined}>{group.label}</h2>
          <ul aria-label={shellLabels().lineToday}>{done.map(c => row(c, true))}{tape.ahead(prepared.length ? prepared.map(c => row(c, true)) : null, new Set(done.flatMap(c => c.eventId && c.state !== 'prepared' ? [c.eventId] : [])))}</ul>
        </div>
      }
      const dated = !!line && !loading && daysAgo(group.at) < 7
      return <div className={`native-meeting-day${loading && line && n === 0 ? ' day-line' : ''}`} key={group.key}>
        <h2 data-row-heading={loading ? undefined : group.key} data-testid={loading ? undefined : "past-day"}>{loading ? <span className="loading-bar" style={{ width: 48 }} /> : group.label}</h2>
        {dated && <span className="day-date">{daysAgo(group.at) < 2 ? longDate(group.at) : new Date(group.at).toLocaleDateString(language(), { day: 'numeric', month: 'long' })}</span>}
        <ul>{group.cards.map((meeting) => loading ? <li className="native-meeting-row" key={meeting.id}><PastCard c={meeting} onOpen={onOpen} me="" showFolders={showFolders} loading timed={!!line} tape={!!line && n === 0} /></li> : row(meeting, false))}</ul>
      </div>
    })}
    {more && <div data-testid="past-more" ref={sentinel} className="h-8" aria-hidden="true" />}
    {!loading && selected.length > 0 && <MeetingSelectionBar ids={selected} memberships={memberships} list={list} busy={busy} clear={() => select({ type: 'clear' })} trash={() => void trash(selected)} />}
  </section>
}

/** when: in place of the time (the Trash shows the day); fixed: not dragged onto folders */
export function PastCard({ c, onOpen, openFolder, openFolders, more, when, fixed, me, selected, dragIds, showFolders = true, loading = false, timed, tape, tasks }: {
  /** Início: the row leads with its time */ timed?: boolean; /** on today's tape: its piece of the rail, what came out of it, how long it took */ tape?: boolean; /** open tasks it left */ tasks?: number; more?: ReactNode; selected?: boolean; dragIds?: string[]; loading?: boolean; c: MeetingCard; onOpen: (id: string) => void; openFolder?: (id: string) => void; openFolders?: (suggestedId: string) => void; when?: string; fixed?: boolean; me: string; showFolders?: boolean }) {
  const recording = c.state === 'recording'
  // Goma: a meeting being processed (or that failed) says so on its row
  const live = useProcessing(c.id)
  const processing = loading || recording ? undefined : live ?? fallbackStatus(c.id, { transcriptionState: c.transcriptionState })
  const minutes = (c.state === 'done' || c.state === 'stopped') && c.endedAt != null
    ? Math.max(1, Math.round((c.durationMs ?? (c.endedAt - c.startedAt)) / 60_000)) : null
  const initials = c.attendees[0]?.name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => Array.from(part)[0]).join('').toLocaleUpperCase()
  // up to two attendees, each as their own smiling avatar (drawn locally)
  const faces = c.attendees.map(p => p.name?.trim() || p.email || '').filter(Boolean).slice(0, 2)
  const filed = c.folders?.map(folder => <button className="meeting-folder-pill" data-testid={loading ? undefined : "past-note-folder"} data-folder-color={folder.color} data-opens={!!openFolder && !loading} title={folder.name} key={folder.id} disabled={loading}
    onClick={e => { e.stopPropagation(); if (openFolder) openFolder(folder.id); else onOpen(c.id) }}>
    <span className="meeting-folder-dot" aria-hidden="true" /><span className="meeting-folder-name">{loading ? <span className="loading-bar" style={{ width: 46 }} /> : folder.name}</span>
  </button>)
  // dragged onto a folder in the sidebar, it goes into that folder
  return <div data-testid={loading ? undefined : "past-note"} className="native-meeting-card" data-state={loading ? undefined : c.state}
    style={tape && minutes != null ? { ['--len' as string]: tapeLength(minutes * 60_000) } : undefined} draggable={!fixed && !loading} onDragStart={fixed ? undefined : (e) => {
    if ((e.target as HTMLElement).closest('.meeting-folders')) { e.preventDefault(); return }
    e.dataTransfer.setData(MEETING_DRAG, dragIds && dragIds.length > 1 ? JSON.stringify(dragIds) : c.id)
    e.dataTransfer.effectAllowed = 'link'
    const preview = document.createElement('div')
    preview.className = 'meeting-drag-preview'
    preview.setAttribute('aria-hidden', 'true')
    preview.append(e.currentTarget.querySelector('.meeting-identity')!.cloneNode(true), e.currentTarget.querySelector('.meeting-description strong')!.cloneNode(true))
    if (dragIds && dragIds.length > 1) { const count = document.createElement('span'); count.className = 'meeting-drag-count'; count.textContent = t('{count} meetings', { count: dragIds.length }); preview.append(count) }
    document.body.append(preview)
    e.dataTransfer.setDragImage(preview, 24, 24)
    // The native drag keeps its snapshot after this frame; no duplicate row stays in the page.
    requestAnimationFrame(() => preview.remove())
  }}>
    <button data-meeting-id={c.id} disabled={loading} onClick={() => onOpen(c.id)} aria-pressed={selected} className="native-meeting-link">
    <span className="meeting-content">
    {timed && <time className="line-time" dateTime={loading ? undefined : new Date(c.startedAt).toISOString()}>{loading ? <span className="loading-bar" style={{ width: 34 }} /> : timeOf(c.startedAt)}</time>}
    <span className={`meeting-identity ${recording ? 'recording' : ''}`} aria-hidden="true">{loading ? null : selected ? <Check size={16} data-testid="meeting-selected" /> : recording ? <Mic className="flex-none" size={16} /> : faces.length ? <span className="meeting-faces" data-count={faces.length}>{faces.map(name => <img key={name} src={avatarFor(name)} alt="" />)}</span> : initials || <FileText size={16} />}</span>
    <span className="meeting-description"><strong>{loading ? <span className="loading-bar" style={{ width: c.title.length * 6, maxWidth: '85%' }} /> : c.title}{!loading && c.starred && <StarFilled size={12} className="meeting-star" data-testid="past-note-starred" aria-label={directoryLabels().starred} role="img" aria-hidden={false} />}</strong>{tape && !loading && !!tasks ? <span className="line-people"><span data-testid={loading ? undefined : "past-note-attendees"} title={c.attendees.map((p) => p.name).join(', ') || undefined}>{loading ? <span className="loading-bar" style={{ width: 110 }} /> : (processing && processing.stage !== 'done' ? '' : transcriptionLabel(c.transcriptionState)) || (c.attendees.length ? peopleSummary(c.attendees, me) : t('Personal notes'))}</span><span className="line-tasks" data-testid="line-tasks" title={shellLabels().lineTasksTitle}><TaskIcon size={13} aria-hidden="true" />{fill(tasks === 1 ? shellLabels().lineTask1 : shellLabels().lineTasks, { n: tasks })}</span></span> : <span data-testid={loading ? undefined : "past-note-attendees"} title={c.attendees.map((p) => p.name).join(', ') || undefined}>{loading ? <span className="loading-bar" style={{ width: 110 }} /> : (processing && processing.stage !== 'done' ? '' : transcriptionLabel(c.transcriptionState)) || (c.attendees.length ? peopleSummary(c.attendees, me) : t('Personal notes'))}</span>}
    {tape && !loading && c.preview && <span className="line-outcome" data-testid="line-outcome" title={c.preview}>{c.preview}</span>}
    </span>
    </span>
    <span className="meeting-meta row-swap-meta">{recording ? <span className="meeting-live"><Circle size={6} fill="currentColor" />{c.paused ? t('Paused') : t('Recording')}</span> : <>{processing && <ProcessingChip status={processing} />}<time>{loading ? <span className="loading-bar" style={{ width: 45 }} /> : when ?? timeOf(c.startedAt)}</time>{minutes != null && <small data-testid="past-note-duration">{loading ? <span className="loading-bar" style={{ width: 26 }} /> : timed ? lineDuration(minutes * 60_000) : t('{count} min', { count: minutes })}</small>}</>}</span>
    </button>
    {more}
    {showFolders && <div className="meeting-folders" data-testid={loading ? undefined : "past-note-folders"}>
      {fixed || loading ? filed : <FolderChip meetingId={c.id} row rowFolders={c.folders ?? []} onChoose={openFolders ?? (() => onOpen(c.id))}>{filed}</FolderChip>}
    </div>}
  </div>
}

/** The real row and date-group layout, with representative line lengths rather than viewport-wide bars. */
export function MeetingListLoading({ grouped = true, showFolders = true, line = false }: { grouped?: boolean; showFolders?: boolean; /** Início: rows that lead with their time */ line?: boolean }) {
  const cards: MeetingCard[] = Array.from({ length: 5 }, (_, n) => ({
    id: `loading-${n}`, title: ['Weekly planning', 'Design and audio review', 'Team standup'][n % 3],
    state: 'done', preview: '', eventId: null, app: null, language: null, titleSource: 'user', startedAt: new Date(2026, 0, n < 3 ? 2 : 1).getTime(), endedAt: 1, durationMs: 120000,
    attendees: [], folders: n % 2 ? [{ id: 'loading-folder', name: '', color: 'violet', icon: 'folder', count: 0 }] : [],
  }))
  return grouped ? <PastNotes cards={cards} day="" more={false} sentinel={() => {}} onOpen={() => {}} showFolders={showFolders} loading line={line || undefined} />
    : <ul>{cards.map(c => <li className="native-meeting-row trash-row" key={c.id}><PastCard c={c} onOpen={() => {}} me="" loading /></li>)}</ul>
}
