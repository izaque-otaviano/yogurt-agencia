import { useEffect, useRef, useState } from 'react'
import { language, t } from '../../../shared/i18n'
import { formatProjectUpdate } from '../../../shared/projectUpdate'
import { InlineError } from './InlineError'
import { Modal, ModalClose } from './Modal'

const copy = {
  'pt-BR': {
    generate: 'Gerar atualização', title: 'Atualização do projeto', message: 'Mensagem para o cliente',
    empty: 'Registre uma aprovação ou pendência nesta pasta para gerar a atualização.',
    copy: 'Copiar para o WhatsApp',
  },
  en: {
    generate: 'Generate update', title: 'Project update', message: 'Client message',
    empty: 'Record an approval or task in this folder to generate an update.',
    copy: 'Copy for WhatsApp',
  },
}
const labels = () => copy[language() === 'pt-BR' ? 'pt-BR' : 'en']

export function ProjectUpdateButton({ folderId }: { folderId: string }) {
  const [open, setOpen] = useState(false)
  const trigger = useRef<HTMLButtonElement>(null)
  return <>
    <button ref={trigger} type="button" className="workspace-button" aria-haspopup="dialog"
      onClick={() => setOpen(true)}>{labels().generate}</button>
    {open && <ProjectUpdateDialog folderId={folderId} onClose={() => {
      setOpen(false); trigger.current?.focus({ preventScroll: true })
    }} />}
  </>
}

function ProjectUpdateDialog({ folderId, onClose }: { folderId: string; onClose: () => void }) {
  const label = labels(), locale = language()
  const [draft, setDraft] = useState<string | null>()
  const [attempt, setAttempt] = useState(0)
  const [loadFailed, setLoadFailed] = useState(false)
  const [copied, setCopied] = useState<'ok' | 'failed'>()
  const copyRequest = useRef(0)
  useEffect(() => {
    let active = true
    setLoadFailed(false)
    void window.yogurt.folders.projectUpdate(folderId).then(update => {
      if (!active) return
      if (update) setDraft(formatProjectUpdate(update, locale) || null)
      else setLoadFailed(true)
    }, () => { if (active) setLoadFailed(true) })
    return () => { active = false }
  }, [folderId, attempt, locale])

  return <Modal title={label.title} testId="project-update" onCancel={onClose}>
    <div className="modal-actions">
      {loadFailed && <InlineError testId="project-update-error" retry={() => setAttempt(n => n + 1)} />}
      {draft === undefined && !loadFailed && <p role="status" className="text-sm text-muted">{t('Preparing…')}</p>}
      {draft === null && <p className="text-sm text-muted">{label.empty}</p>}
      {typeof draft === 'string' && <label className="grid gap-1 text-xs text-muted">{label.message}
        <textarea dir="auto" rows={14} className="max-h-[55vh] w-full resize-y rounded-lg border border-line bg-[var(--control)] p-3 text-sm leading-relaxed text-ink"
          value={draft} onChange={event => { copyRequest.current++; setDraft(event.target.value); setCopied(undefined) }} />
      </label>}
      {typeof draft === 'string' && <button type="button" className="modal-button primary" disabled={!draft.trim()} onClick={async () => {
        const request = ++copyRequest.current
        try { await navigator.clipboard.writeText(draft); if (request === copyRequest.current) setCopied('ok') }
        catch { if (request === copyRequest.current) setCopied('failed') }
      }}>{label.copy}</button>}
      {copied && <p role="status" className={copied === 'failed' ? 'text-xs text-danger' : 'text-xs text-muted'}>
        {copied === 'ok' ? t('Copied') : t("Yogurt couldn't copy.")}
      </p>}
      <ModalClose type="button" data-dialog-cancel className="workspace-button">{t('Close')}</ModalClose>
    </div>
  </Modal>
}
