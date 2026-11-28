import { useCallback, useEffect, useState } from 'react'
import { Check, Copy } from './Icons'
import { LoadingContent } from './LoadingContent'
import { Swap, SwapText } from './Swap'
import type { McpStatus } from '../../../shared/types'
import { t } from '../../../shared/i18n'
import { osWords } from '../keys'
import { useSettingSave } from '../useSettingSave'

/** AI apps on this Mac using meetings through MCP: reading off until turned on, changes off until turned on too, with what that means */
export function AiApps({ heading = true }: { heading?: boolean } = {}) {
  const [status, setStatus] = useState<McpStatus>()
  const [copied, setCopied] = useState(false)
  useEffect(() => {
    void window.yogurt.mcp.status().then(setStatus)
    return window.yogurt.mcp.onClients((clients) => setStatus((s) => s && { ...s, clients }))
  }, [])
  const change = useSettingSave('ai-apps-retry', useCallback(() => { void window.yogurt.mcp.status().then(setStatus) }, []))
  const toggle = () => status && change.save(async () => { setStatus(await window.yogurt.mcp.set(!status.enabled)) })
  const toggleChanges = () => status && change.save(async () => { setStatus(await window.yogurt.mcp.setChanges(!status.changes)) })
  const copy = () => { if (status) void navigator.clipboard.writeText(status.command).then(() => setCopied(true)) }
  const on = !!status?.enabled
  return (
    <>
      {heading && <h2 className="settings-section-heading">{t('AI apps')}</h2>}
      <LoadingContent pending={!status} testId="ai-apps-loading"><div data-testid="ai-apps" className="settings-group">
        <div className="settings-row">
          <div className="settings-row-copy">
            <p className="settings-label">{t('Let AI apps read your meetings')}</p>
            <p className="settings-description">{osWords({ mac: t('Apps on this Mac can read your meetings, notes, transcripts and recordings. If an app uses an online AI, what it reads goes to that AI.'), other: t('Apps on this computer can read your meetings, notes, transcripts and recordings. If an app uses an online AI, what it reads goes to that AI.') })}</p>
          </div>
          <button data-testid="ai-apps-toggle" disabled={change.busy} role="switch" aria-checked={on} aria-label={t('Let AI apps read your meetings')} onClick={toggle} className="settings-toggle">
            <span className="settings-toggle-knob" />
          </button>
        </div>

        {on && status &&
          <div className="settings-row">
            <div className="settings-row-copy">
              <p className="settings-label">{t('Let AI apps make changes')}</p>
              <p className="settings-description">{t('They can file and rename meetings, edit notes, start and stop recording, and bring in meetings from other notes apps. Nothing is deleted for good: removed meetings go to the Trash.')}</p>
            </div>
            <button data-testid="ai-apps-changes-toggle" disabled={change.busy} role="switch" aria-checked={status.changes} aria-label={t('Let AI apps make changes')} onClick={toggleChanges} className="settings-toggle">
              <span className="settings-toggle-knob" />
            </button>
          </div>
        }
        {on && status &&
          <div className="settings-row">
            <div className="settings-row-copy">
              <p className="settings-description">{t('Copy this command and add it as a local MCP server in your AI app.')}</p>
              <div className="mt-3 flex min-w-0 items-center gap-2 rounded-md border border-line bg-bg p-1.5">
                <input data-testid="ai-apps-command" aria-label={t('MCP command')} dir="ltr" readOnly value={status.command} className="min-w-0 flex-1 bg-transparent px-2 font-mono text-[12px] text-muted" />
                <button data-testid="ai-apps-copy" onClick={copy} className="workspace-button shrink-0">
                  <Swap show={copied ? 'done' : 'copy'} options={{ copy: <Copy size={14} className="text-muted" />, done: <Check size={14} className="text-muted" /> }} /><SwapText text={copied ? t('Copied') : t('Copy')} widest={t('Copied')} />
                </button>
              </div>
              {status.clients.length > 0 && <p data-testid="ai-apps-clients" aria-live="polite" className="mt-3 text-[12px] leading-[18px] text-muted">
                {t('Connected apps · {apps}', { apps: [...new Set(status.clients)].join(', ') })}
              </p>}
            </div>
          </div>
        }
      </div></LoadingContent>
    </>
  )
}

