import { useEffect, useRef, useState } from 'react'
import { retryToast, toasts } from './components/TrashToast'
import { t } from '../../shared/i18n'

const settingsRetried = new EventTarget()

/** Keep the displayed value until main confirms the write. A retry repeats the requested value. */
export function useSettingSave(actionId: string, refresh: () => void) {
  const [busy, setBusy] = useState(false)
  const pending = useRef(new Set<string>())
  const mounted = useRef(true)
  // A toast survives navigation. Refresh the mounted panel if a previous instance retries.
  useEffect(() => {
    mounted.current = true
    settingsRetried.addEventListener(actionId, refresh)
    return () => {
      mounted.current = false
      settingsRetried.removeEventListener(actionId, refresh)
    }
  }, [actionId, refresh])
  const save = async (write: () => Promise<void>, retryId = actionId, retry = false) => {
    const id = retryId + '-error'
    if (pending.current.has(id)) return
    pending.current.add(id)
    setBusy(true)
    toasts.close(id)
    try {
      await write()
      if (retry && !mounted.current) settingsRetried.dispatchEvent(new Event(actionId))
    }
    catch { retryToast(id, t("Couldn't save your changes"), retryId, () => save(write, retryId, true)) }
    finally {
      pending.current.delete(id)
      setBusy(pending.current.size > 0)
    }
  }
  return { save, busy }
}

