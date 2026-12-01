import { ProgressBar } from './ProgressBar'
import { useEffect, useState } from 'react'
import type { AccountStatus } from '../../../main/cloud/account'
import { accountLabels } from '../accountLabels'
import { Modal, ModalClose } from './Modal'
import { SyncSettings } from './SyncSettings'
import { syncLabels } from '../syncLabels'

/** Settings → Google account: sign in, the recovery key (shown once, or typed on another computer), sign out */
export function AccountSettings() {
  const label = accountLabels()
  const [status, setStatus] = useState<AccountStatus>()
  const [busy, setBusy] = useState<'sign-in' | 'key' | 'sign-out' | null>(null)
  const [error, setError] = useState('')
  const [typed, setTyped] = useState('')
  const [shown, setShown] = useState<{ key: string; first: boolean } | null>(null)
  const [confirmOut, setConfirmOut] = useState(false)

  useEffect(() => {
    const load = () => void window.yogurt.account.status().then(setStatus)
    load()
    return window.yogurt.account.onChange(load)
  }, [])

  const signIn = async () => {
    setBusy('sign-in'); setError('')
    const got = await window.yogurt.account.signIn().finally(() => setBusy(null))
    if (!got.ok) { setError(label.errors[got.error]); return }
    setStatus(got.status)
    if (got.recoveryKey) setShown({ key: got.recoveryKey, first: true })
  }
  const unlock = async () => {
    setBusy('key'); setError('')
    const got = await window.yogurt.account.enterKey(typed).finally(() => setBusy(null))
    if (!got.ok) { setError(label.keyErrors[got.error]); return }
    setTyped(''); setStatus(await window.yogurt.account.status())
  }
  const showKey = async () => {
    const key = await window.yogurt.account.recoveryKey()
    if (key) setShown({ key, first: false })
  }

  return <>
    <h2 className="settings-section-heading">{label.heading}</h2>
    <div data-testid="account" className="settings-group">
      {(!status || status.status === 'signed-out') && <div className="settings-row">
        <div className="settings-row-copy">
          <p className="settings-description">{status && !status.configured ? label.notConfigured : label.intro}</p>
          {busy === 'sign-in' && <><p role="status" className="settings-description">{label.waiting}</p><ProgressBar label={label.waiting} /></>}
        </div>
        <button data-testid="account-sign-in" className="workspace-button primary" disabled={!status?.configured || !!busy} onClick={() => void signIn()}>
          {label.signIn}
        </button>
      </div>}

      {status?.status === 'needs-key' && <form className="settings-row" onSubmit={e => { e.preventDefault(); void unlock() }}>
        <div className="settings-row-copy">
          <p className="settings-label">{label.signedInAs.replace('{email}', status.email)}</p>
          <p className="settings-description">{label.needsKey}</p>
          <label className="settings-description" htmlFor="account-key">{label.keyLabel}</label>
          <input id="account-key" data-testid="account-key" className="settings-name-field account-key-field" value={typed} autoComplete="off" spellCheck={false}
            placeholder={label.keyPlaceholder} onChange={e => setTyped(e.target.value)} />
        </div>
        <button type="submit" data-testid="account-unlock" className="workspace-button primary" disabled={!typed.trim() || !!busy}>{label.unlock}</button>
      </form>}

      {status?.status === 'ready' && <div className="settings-row">
        <div className="settings-row-copy">
          <p className="settings-label" data-testid="account-email">{label.signedInAs.replace('{email}', status.email)}</p>
          <p className="settings-description">{label.calendarOn}</p>
        </div>
        <span className="flex flex-wrap gap-2">
          <button data-testid="account-show-key" className="workspace-button" onClick={() => void showKey()}>{label.showKey}</button>
          <button data-testid="account-sign-out" className="workspace-button" disabled={!!busy} onClick={() => setConfirmOut(true)}>{label.signOut}</button>
        </span>
      </div>}

      {error && <p role="alert" data-testid="account-error" className="settings-description text-danger">{error}</p>}
    </div>

    {status?.status === 'ready' && <>
      <h2 className="settings-section-heading">{syncLabels().heading}</h2>
      <SyncSettings />
    </>}

    {shown && <RecoveryKeyDialog keyText={shown.key} first={shown.first} onClose={() => setShown(null)} />}
    {confirmOut && <Modal title={label.signOut} description={label.signOutConfirm} role="alertdialog" testId="account-sign-out-confirm" onCancel={() => setConfirmOut(false)}>
      <div className="modal-actions">
        <button className="modal-button primary" onClick={async () => { setBusy('sign-out'); await window.yogurt.account.signOut().finally(() => setBusy(null)); setConfirmOut(false) }}>{label.signOut}</button>
        <ModalClose className="workspace-button">{label.close}</ModalClose>
      </div>
    </Modal>}
  </>
}

function RecoveryKeyDialog({ keyText, first, onClose }: { keyText: string; first: boolean; onClose: () => void }) {
  const label = accountLabels()
  const [copied, setCopied] = useState(false)
  const [saved, setSaved] = useState(!first)
  return <Modal title={label.keyTitle} description={label.keyWhy} testId="account-recovery-key" onCancel={() => { if (saved) onClose() }}>
    <div className="modal-actions">
      <output data-testid="account-recovery-text" className="account-recovery-key">{keyText}</output>
      <p className="settings-description">{label.keyWarn}</p>
      <button className="workspace-button" onClick={async () => { try { await navigator.clipboard.writeText(keyText); setCopied(true) } catch { setCopied(false) } }}>
        {copied ? label.copied : label.copy}
      </button>
      {first && <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={saved} onChange={e => setSaved(e.target.checked)} />{label.saved}</label>}
      <button data-testid="account-key-done" className="modal-button primary" disabled={!saved} onClick={onClose}>{first ? label.done : label.close}</button>
    </div>
  </Modal>
}
