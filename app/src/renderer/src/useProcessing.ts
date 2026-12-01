// Goma: every meeting's processing status, heard once for the whole window (one listener, read by each note and row)
import { useEffect, useState } from 'react'
import type { ProcessingStatus } from '../../shared/processingStatus'

const statuses = new Map<string, ProcessingStatus>()
const listeners = new Set<() => void>()
let started = false
const emit = () => { for (const f of listeners) f() }

function start() {
  if (started) return
  started = true
  const api = window.yogurt?.processing
  if (!api) return
  const heard = new Set<string>()
  api.onChange(s => {
    heard.add(s.meetingId)
    if ('cleared' in s) statuses.delete(s.meetingId); else statuses.set(s.meetingId, s)
    emit()
  })
  // a window opened while something was already on its way shows it (what came since is newer)
  void api.all().then(list => { for (const s of list) if (!heard.has(s.meetingId)) statuses.set(s.meetingId, s); emit() }, () => {})
}
const subscribe = (f: () => void) => { start(); listeners.add(f); return () => { listeners.delete(f) } }

/** the live status of one meeting, or undefined when nothing is being processed (or the main process has none) */
export function useProcessing(id: string): ProcessingStatus | undefined {
  // plain state and effect (not useSyncExternalStore), so a note rendered on the server or in a test needs nothing more
  const [status, setStatus] = useState(() => statuses.get(id))
  useEffect(() => {
    const read = () => setStatus(statuses.get(id))
    const off = subscribe(read)
    read()
    return off
  }, [id])
  return status
}
