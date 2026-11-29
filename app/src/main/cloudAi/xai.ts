import { AiError, classify, type CloudSegment, type ProviderEndpoint } from './openaiCompat'

export const XAI_PRICES = {
  checked: '2026-11-29',
  source: 'https://docs.x.ai/developers/models/speech-to-text',
  transcriptionUsdPerHour: 0.10,
  // A deliberately high reservation for selectable text models; actual usage replaces it.
  textInputUsdPerMillion: 10,
  textOutputUsdPerMillion: 50,
} as const

export const ticksToUsd = (ticks: unknown): number | null =>
  typeof ticks === 'number' && Number.isFinite(ticks) && ticks >= 0 ? ticks / 10_000_000_000 : null

export const estimateAudio = (seconds: number) => Math.max(0.0001, seconds / 3600 * XAI_PRICES.transcriptionUsdPerHour * 1.25)
export const estimateText = (inputCharacters: number, maxOutputTokens: number) =>
  Math.max(0.0001, Math.ceil(inputCharacters / 3) / 1_000_000 * XAI_PRICES.textInputUsdPerMillion + maxOutputTokens / 1_000_000 * XAI_PRICES.textOutputUsdPerMillion)

export async function xaiTranscribe(p: ProviderEndpoint, key: string, model: string,
  audio: { bytes: Uint8Array; name: string; mime: string },
  o: { fetcher?: typeof fetch; language?: string | null; prompt?: string; signal?: AbortSignal } = {}): Promise<{ text: string; segments: CloudSegment[]; costUsd: number | null; durationSeconds: number }> {
  const form = new FormData()
  form.append('model', model)
  form.append('diarize', 'true')
  if (o.language) form.append('language', o.language)
  if (o.prompt) for (const term of o.prompt.split(/[,\n]/).map(s => s.trim()).filter(Boolean).slice(0, 30)) form.append('keyterm', term.slice(0, 50))
  // xAI requires the file after all option fields.
  form.append('file', new Blob([new Uint8Array(audio.bytes)], { type: audio.mime }), audio.name)
  let res: Response
  try {
    res = await (o.fetcher ?? fetch)(`${p.baseUrl}/stt`, { method: 'POST', headers: { authorization: `Bearer ${key}` }, body: form,
      signal: o.signal ? AbortSignal.any([o.signal, AbortSignal.timeout(300_000)]) : AbortSignal.timeout(300_000) })
  } catch (e) { throw new AiError('offline', null, e instanceof Error ? e.name : '') }
  if (!res.ok) throw classify(res.status, await res.text().catch(() => ''))
  const data = await res.json() as { text?: string; duration?: number; usage?: { cost_in_usd_ticks?: number }; words?: Array<{ text?: string; start?: number; end?: number; speaker?: number }> }
  const segments = (data.words ?? []).map(w => ({ text: String(w.text ?? '').trim(), startMs: Math.round(Number(w.start) * 1000),
    endMs: Math.round(Number(w.end) * 1000), ...(Number.isInteger(w.speaker) ? { speaker: `Pessoa ${Number(w.speaker) + 1}` } : {}) }))
    .filter(w => w.text && Number.isFinite(w.startMs) && Number.isFinite(w.endMs) && w.endMs >= w.startMs)
  return { text: String(data.text ?? '').trim(), segments, costUsd: ticksToUsd(data.usage?.cost_in_usd_ticks), durationSeconds: Number(data.duration) || 0 }
}
