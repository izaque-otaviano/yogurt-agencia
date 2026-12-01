import { useEffect, useState } from 'react'
import type { SyncStatus } from '../../../main/cloud/sync'
import { relativeTime, syncLabels, syncLine } from '../syncLabels'

/** Live sync state from the main process (null before the first answer; undefined in a build without sync) */
export function useSyncStatus(): SyncStatus | null | undefined {
  const api = window.yogurt.sync
  const [status, setStatus] = useState<SyncStatus | null>(null)
  const [, setTick] = useState(0)
  useEffect(() => {
    if (!api) return
    let live = true
    void api.status().then(s => { if (live) setStatus(s) }, () => {})
    const off = api.onChange(s => setStatus(s))
    // "5 minutes ago" moves on by itself
    const t = setInterval(() => setTick(n => n + 1), 30_000)
    return () => { live = false; off(); clearInterval(t) }
  }, [api])
  return api ? status : undefined
}

/** Settings → Account, once signed in: the sync switch, its state and errors in plain words, "Sync now", the audio switch */
export function SyncSettings() {
  const l = syncLabels()
  const status = useSyncStatus()
  const [busy, setBusy] = useState(false)
  if (status === undefined) return null
  const set = async (p: { enabled?: boolean; audio?: boolean }) => {
    setBusy(true)
    try { await window.yogurt.sync.set(p) } finally { setBusy(false) }
  }
  const line = status ? syncLine(status) : null
  const ready = !!status && status.state !== 'needs-key' && status.state !== 'signed-out'
  const on = !!status?.enabled
  return <div data-testid="sync-settings" className="settings-group gs-sync">
    <div className="settings-row">
      <div className="settings-row-copy">
        <label htmlFor="sync-toggle" className="settings-label">{l.enabled}</label>
        <p id="sync-description" className="settings-description">{l.enabledHint}</p>
      </div>
      <button id="sync-toggle" data-testid="sync-toggle" role="switch" aria-checked={on} aria-describedby="sync-description" disabled={!status || busy || !ready}
        onClick={() => void set({ enabled: !on })} className="settings-toggle"><span className="settings-toggle-knob" /></button>
    </div>
    {status && <div className="settings-row">
      <div className="settings-row-copy" aria-live="polite">
        <p data-testid="sync-state" className={`settings-label gs-sync-state${line?.tone === 'warn' ? ' text-danger' : ''}`} role={line?.tone === 'warn' ? 'alert' : 'status'}>{line?.text}</p>
        {ready && on && <p data-testid="sync-pending" className="settings-description">
          {status.pending > 0 ? l.pending(status.pending) : status.lastSyncAt ? l.upToDate : ''}
          {status.state === 'paused' && status.retryAt ? `${status.pending > 0 ? ' · ' : ''}${l.retry.replace('{when}', relativeTime(status.retryAt))}` : ''}
        </p>}
        {ready && on && status.audio && status.audioSkipped > 0 && <p className="settings-description">{l.audioSkipped(status.audioSkipped)}</p>}
      </div>
      {ready && on && <button data-testid="sync-now" className="workspace-button" disabled={status.state === 'syncing'}
        onClick={() => void window.yogurt.sync.now()}>{status.state === 'syncing' ? l.syncing : l.now}</button>}
    </div>}
    {ready && on && <div className="settings-row">
      <div className="settings-row-copy">
        <label htmlFor="sync-audio-toggle" className="settings-label">{l.audio}</label>
        <p id="sync-audio-description" className="settings-description">{l.audioHint}</p>
      </div>
      <button id="sync-audio-toggle" data-testid="sync-audio-toggle" role="switch" aria-checked={status.audio} aria-describedby="sync-audio-description" disabled={busy}
        onClick={() => void set({ audio: !status.audio })} className="settings-toggle"><span className="settings-toggle-knob" /></button>
    </div>}
  </div>
}
