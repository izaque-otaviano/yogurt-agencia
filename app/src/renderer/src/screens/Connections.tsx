import { useCallback, useEffect, useState, type ReactNode } from 'react'
import type { AccountStatus } from '../../../main/cloud/account'
import { AiApps } from '../components/AiApps'
import { openAudioUpload } from '../components/AudioUpload'
import { CalendarLinkForm } from '../components/CalendarLinkForm'
import { CalendarDays, Code, FileAudio, Globe, Info, Plus, X } from '../components/Icons'
import { LoadingContent } from '../components/LoadingContent'
import { Modal, ModalClose } from '../components/Modal'
import { accountLabels } from '../accountLabels'
import { useSyncStatus } from '../components/SyncSettings'
import { syncLabels, syncLine } from '../syncLabels'
import { calendarLabels } from '../calendarLabels'
import { settingsLabels } from '../settingsLabels'
import { t } from '../../../shared/i18n'

type CalendarView = Awaited<ReturnType<typeof window.yogurt.calendar.list>>

/** A connection card: what it is, whether it is on, and what you can do with it. */
function Card({ id, icon, title, hint, state, tone = 'off', children }: {
  id: string; icon: ReactNode; title: string; hint?: string; state?: string; tone?: 'on' | 'off' | 'warn'; children?: ReactNode
}) {
  return <section className="gc-card" data-testid={'connection-' + id} aria-labelledby={'connection-' + id + '-title'}>
    <header className="gc-card-head">
      <span className="gc-card-icon" aria-hidden="true">{icon}</span>
      <div className="gc-card-copy">
        <h2 id={'connection-' + id + '-title'} className="gc-card-title">{title}</h2>
        {hint && <p className="gc-card-hint">{hint}</p>}
      </div>
      {state && <span className="gc-chip" data-tone={tone} data-testid={'connection-' + id + '-state'}>{state}</span>}
    </header>
    {children && <div className="gc-card-body">{children}</div>}
  </section>
}

/** Google: the same sign-in the account uses, with its real states and errors. */
function GoogleCard({ view, onRefresh }: { view?: CalendarView; onRefresh(): void }) {
  const l = settingsLabels(), a = accountLabels()
  const [status, setStatus] = useState<AccountStatus>()
  const [failed, setFailed] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [confirm, setConfirm] = useState(false)
  const sync = useSyncStatus()
  const load = useCallback(() => {
    setFailed(false)
    void window.yogurt.account.status().then(setStatus, () => setFailed(true))
  }, [])
  useEffect(() => { load(); return window.yogurt.account.onChange(load) }, [load])
  const signIn = async () => {
    setBusy(true); setError('')
    const got = await window.yogurt.account.signIn().catch(() => ({ ok: false, error: 'failed' }) as const).finally(() => setBusy(false))
    if (!got.ok) { setError(a.errors[got.error as keyof typeof a.errors] ?? a.errors.failed); return }
    setStatus(got.status); onRefresh()
    // the first computer gets its recovery key once: Settings shows it with the safe-keeping steps
    if (got.recoveryKey) window.yogurt.nav.go('/settings/account')
  }
  const ready = status?.status === 'ready', locked = status?.status === 'needs-key'
  const state = failed ? undefined : !status ? undefined : ready ? l.googleOn : locked ? l.googleLocked : l.googleOff
  const calendarError = ready && view?.googleError ? calendarLabels().errors[view.googleError] : ''
  return <Card id="google" icon={<Globe size={18} />} title={l.google} hint={l.googleHint} state={state} tone={ready ? 'on' : locked ? 'warn' : 'off'}>
    <LoadingContent pending={!status && !failed} testId="connection-google-loading">
      {failed ? <div className="gc-row">
        <p role="alert" className="gc-note text-danger">{l.googleOffline}</p>
        <button className="workspace-button" data-testid="connection-google-retry" onClick={load}>{l.retry}</button>
      </div> : status && <>
        {status.status === 'signed-out' && <div className="gc-row">
          <p className="gc-note">{status.configured ? l.googleOffHint : a.notConfigured}</p>
          <button data-testid="connection-google-sign-in" className="workspace-button primary" hidden={!status.configured} disabled={!status.configured || busy} onClick={() => void signIn()}>{a.signIn}</button>
        </div>}
        {locked && <div className="gc-row">
          <p className="gc-note">{a.signedInAs.replace('{email}', status.email)}. {a.needsKey}</p>
          <button className="workspace-button primary" onClick={() => window.yogurt.nav.go('/settings/account')}>{l.openSettings}</button>
        </div>}
        {ready && <div className="gc-row">
          <p className="gc-note" data-testid="connection-google-email">{a.signedInAs.replace('{email}', status.email)}</p>
          <button data-testid="connection-google-sign-out" className="workspace-button" disabled={busy} onClick={() => setConfirm(true)}>{a.signOut}</button>
        </div>}
        {ready && sync && <div className="gc-row">
          <p data-testid="connection-google-sync" className={`gc-note${syncLine(sync).tone === 'warn' ? ' text-danger' : ''}`}>{syncLabels().heading}: {syncLine(sync).text}</p>
          <button className="workspace-button" onClick={() => window.yogurt.nav.go('/settings/account')}>{l.openSettings}</button>
        </div>}
        {busy && <p role="status" className="gc-note">{a.waiting}</p>}
        {calendarError && <p role="alert" data-testid="connection-google-error" className="gc-note text-danger">{calendarError}</p>}
        {error && <p role="alert" data-testid="connection-google-sign-in-error" className="gc-note text-danger">{error}</p>}
      </>}
    </LoadingContent>
    {confirm && <Modal title={a.signOut} description={a.signOutConfirm} role="alertdialog" testId="connection-google-sign-out-confirm" onCancel={() => setConfirm(false)}>
      <div className="modal-actions">
        <ModalClose className="workspace-button" data-dialog-cancel>{a.close}</ModalClose>
        <button className="modal-button primary" onClick={async () => { setBusy(true); await window.yogurt.account.signOut().catch(() => false).finally(() => setBusy(false)); setConfirm(false); load(); onRefresh() }}>{a.signOut}</button>
      </div>
    </Modal>}
  </Card>
}

/** Calendars connected by an ICS link, and the Mac's own calendar when this is a Mac. */
function CalendarCards({ view, onRefresh }: { view?: CalendarView; onRefresh(): void }) {
  const l = settingsLabels()
  const link = !!window.yogurt.capabilities.calendarLink
  const [adding, setAdding] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(false)
  const links = view?.calendars.filter(c => c.link) ?? []
  const remove = async (id: string) => {
    setBusy(true); setError(false)
    try { if (!await window.yogurt.calendar.removeLink(id)) throw new Error('Calendar unavailable') } catch { setError(true) } finally { setBusy(false); onRefresh() }
  }
  const unreadable = view?.status === 'error'
  const system = view?.systemStatus ?? view?.status
  return <>
    <Card id="calendar-links" icon={<CalendarDays size={18} />} title={l.calendarLinks} hint={l.calendarLinksHint}
      state={view && !unreadable ? (links.length ? l.calendarsCount(links.length) : l.calendarsNone) : undefined} tone={links.length ? 'on' : 'off'}>
      <LoadingContent pending={!view} testId="connection-calendars-loading">
        {unreadable ? <div className="gc-row">
          <p role="alert" className="gc-note text-danger">{l.calendarsError}</p>
          <button className="workspace-button" onClick={onRefresh}>{l.retry}</button>
        </div> : <>
          {links.length > 0 && <ul className="gc-list">
            {links.map(c => <li key={c.id} data-testid="connection-calendar-link">
              <span className="settings-calendar-dot" style={{ backgroundColor: c.color }} aria-hidden="true" />
              <span className="gc-list-name">{c.name}</span>
              <button className="ghost-btn workspace-icon" aria-label={t('Remove') + ': ' + c.name} disabled={busy} onClick={() => void remove(c.id)}><X size={14} aria-hidden="true" /></button>
            </li>)}
          </ul>}
          {error && <p role="alert" className="gc-note text-danger">{t("Couldn't update your calendars. Try again.")}</p>}
          {adding
            ? <div className="gc-form"><CalendarLinkForm only={link ? undefined : 'other'} autoFocus onCancel={() => setAdding(false)} onBusyChange={setBusy}
                onConnected={() => { setAdding(false); onRefresh() }} /></div>
            : <div><button className="workspace-button" data-testid="connection-calendar-add" disabled={busy} onClick={() => setAdding(true)}><Plus size={14} aria-hidden="true" />{l.addByLink}</button></div>}
        </>}
      </LoadingContent>
    </Card>
    {!link && <Card id="mac-calendar" icon={<CalendarDays size={18} />} title={l.macCalendar} hint={l.macCalendarHint}
      state={view ? (system === 'granted' ? l.macCalendarOn : system === 'error' ? undefined : l.macCalendarOff) : undefined} tone={system === 'granted' ? 'on' : 'off'}>
      {view && system !== 'granted' && <div className="gc-row">
        <p className={`gc-note${system === 'error' ? ' text-danger' : ''}`} role={system === 'error' ? 'alert' : undefined}>{system === 'error' ? l.calendarsError : t('Allow calendar access to choose your calendars.')}</p>
        <button className="workspace-button" onClick={() => { if (system === 'error') onRefresh(); else void window.yogurt.calendar.connect().then(onRefresh) }}>{system === 'error' ? l.retry : t('Connect calendar')}</button>
      </div>}
      {view && system === 'granted' && <div className="gc-row">
        <p className="gc-note">{t('Goma reads these calendars and never changes them.')}</p>
        <button className="workspace-button" onClick={() => window.yogurt.nav.go('/settings/calendar')}>{l.manage}</button>
      </div>}
    </Card>}
  </>
}

/** Connections: everything Goma is really connected to, and nothing it isn't. */
export function Connections() {
  const l = settingsLabels()
  const [view, setView] = useState<CalendarView>()
  const reload = useCallback(() => {
    void window.yogurt.calendar.list().then(setView, () => setView({ status: 'error', calendars: [], hideEventsWithoutCallLink: false }))
  }, [])
  useEffect(() => {
    reload()
    window.addEventListener('focus', reload)
    const off = window.yogurt.calendar.onChange(reload)
    return () => { window.removeEventListener('focus', reload); off() }
  }, [reload])
  return <div data-testid="connections" className="connections-screen">
    <div className="settings-titlebar-space" />
    <div className="settings-scroll">
      <div className="gc-page">
        <h1 data-testid="connections-heading" className="gc-heading">{l.connections}</h1>
        <p className="gc-intro">{l.connectionsIntro}</p>
        <GoogleCard view={view} onRefresh={reload} />
        <CalendarCards view={view} onRefresh={reload} />
        <Card id="mcp" icon={<Code size={18} />} title={l.mcp} hint={l.mcpHint}>
          <p className="gc-note">{l.mcpReads}</p>
          <AiApps heading={false} />
        </Card>
        <Card id="audio" icon={<FileAudio size={18} />} title={l.audio} hint={l.audioHint}>
          <div><button className="workspace-button" data-testid="connection-audio-import" onClick={() => void openAudioUpload()}>{l.audioButton}</button></div>
        </Card>
        <p className="gc-unavailable" data-testid="connections-unavailable"><Info size={14} aria-hidden="true" />{l.notAvailable}</p>
      </div>
    </div>
  </div>
}
