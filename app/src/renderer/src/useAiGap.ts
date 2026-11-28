import { useEffect, useState } from 'react'
import { keyIdOf } from '../../shared/aiProviders'

/** Goma: true when the chosen AI for summaries and Ask is a cloud provider that has no API key yet (answers cannot work) */
export function useAiMissingKey(): boolean {
  const [missing, setMissing] = useState(false)
  useEffect(() => {
    let active = true
    const read = () => void window.yogurt.ai?.get().then(view => {
      const choice = view.settings.summary, id = keyIdOf(choice)
      if (active) setMissing(!!id && (choice.kind === 'groq' || choice.kind === 'xai') && !view.keys[id])
    }).catch(() => {})
    read()
    const off = window.yogurt.ai?.onChange?.(read)
    return () => { active = false; off?.() }
  }, [])
  return missing
}
