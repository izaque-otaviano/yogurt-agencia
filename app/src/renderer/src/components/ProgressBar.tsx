/** A real percentage when the task reports one. Otherwise the bar indicates activity. */
export function ProgressBar({ label, value, showValue = false, showLabel = false, className = '', testId }: {
  label: string; value?: number; showValue?: boolean; showLabel?: boolean; className?: string; testId?: string
}) {
  const percent = value !== undefined && Number.isFinite(value) ? Math.round(Math.max(0, Math.min(100, value))) : undefined
  return <div className={`task-progress ${className}`} data-determinate={percent !== undefined}>
    {showLabel && <span className="task-progress-label" aria-hidden="true">{label}</span>}
    <div className="task-progress-track" data-testid={testId} role="progressbar" aria-label={label}
      aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}>
      <span className="task-progress-fill" style={percent === undefined ? undefined : { inlineSize: `${percent}%` }} />
    </div>
    {showValue && percent !== undefined && <span className="task-progress-value" aria-hidden="true">{percent}%</span>}
  </div>
}
