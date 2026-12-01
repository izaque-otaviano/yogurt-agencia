// Goma: a meeting's processing status, as a compact card in the note and a small chip on its row
import type { FailureAction, ProcessingStatus } from '../../../shared/processingStatus'
import { describeProcessing, processingLabels } from '../processingLabels'
import { AudioLines, CircleAlert, Clock, LoaderCircle, Pencil } from './Icons'
import { ProgressBar } from './ProgressBar'

const iconFor = (s: ProcessingStatus) => s.stage === 'failed' ? CircleAlert : s.stage === 'waiting' ? Clock : s.stage === 'summarizing' ? Pencil : s.stage === 'transcribing' ? AudioLines : LoaderCircle

export function ProcessingCard({ status, onAction, busy }: { status: ProcessingStatus; onAction: (a: FailureAction) => void; busy?: boolean }) {
  const text = describeProcessing(status, { now: Date.now() })
  const Icon = iconFor(status)
  return <section data-testid="processing-card" data-stage={status.stage} data-tone={text.tone} className="processing-card"
    role={text.tone === 'failed' ? 'alert' : 'status'} aria-label={processingLabels().statusLabel}>
    <span className="processing-card-icon" aria-hidden="true"><Icon size={16} /></span>
    <div className="processing-card-body">
      <div className="processing-card-head">
        <strong data-testid="processing-title">{text.title}</strong>
        {text.details.length > 0 && <span data-testid="processing-details" className="processing-card-details">{text.details.join(' · ')}</span>}
      </div>
      {text.tone === 'failed'
        ? text.reason && <p data-testid="processing-reason" className="processing-card-reason">{text.reason}</p>
        : <ProgressBar label={text.title} value={text.percent} className="processing-card-bar" testId="processing-bar" />}
    </div>
    {text.action && <button type="button" data-testid="processing-action" data-action={text.action.kind} disabled={busy}
      className={`workspace-button ${text.action.kind.startsWith('retry') ? 'primary' : ''}`} onClick={() => onAction(text.action!.kind)}>{text.action.label}</button>}
  </section>
}

/** the row's short form: "Transcrevendo 40%", "Escrevendo resumo", "Falhou" */
export function ProcessingChip({ status }: { status: ProcessingStatus }) {
  if (status.stage === 'done' || status.stage === 'recording') return null
  const text = describeProcessing(status)
  return <span data-testid="processing-chip" data-tone={text.tone} className="processing-chip" title={text.reason ?? text.title}>
    {text.tone === 'failed' ? <CircleAlert size={11} aria-hidden="true" /> : <span className="processing-chip-dot" aria-hidden="true" />}{text.chip}
  </span>
}
