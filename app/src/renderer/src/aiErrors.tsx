import { useEffect } from 'react'
import { toasts } from './components/TrashToast'
/** What a stopped cloud job says, with what to do; the meeting kept its recording and whatever was transcribed */
const WHY: Record<string, string> = {
  'no-credits': 'sem créditos na xAI. Confira o painel de uso',
  'xai-limit': 'limite da xAI atingido. Confira o painel de uso',
  'local-limit': 'Limite mensal da xAI atingido. Use IA local, escolha outro provedor ou altere o limite em Ajustes → Modelos de IA',
  'invalid-key': 'a chave da API foi recusada. Confira em Ajustes → Modelos de IA',
  'model-unavailable': 'o modelo escolhido não está disponível. Escolha outro em Ajustes → Modelos de IA',
  unsupported: 'o provedor não respondeu a esse pedido. Confira os endereços do provedor em Ajustes → Modelos de IA (um mesmo provedor pode transcrever e resumir, cada um no seu endereço)',
  'rate-limit': 'o limite de uso do provedor foi atingido. Tente de novo mais tarde',
  'too-large': 'o arquivo passou do limite do provedor',
  offline: 'sem conexão com o provedor. Confira a internet',
  server: 'o provedor respondeu com erro',
  'no-audio': 'nenhum áudio foi gravado nesta reunião. Confira em Ajustes se o microfone e o áudio das chamadas estão permitidos',
}
export function aiErrorText(e: { task: 'transcription' | 'summary'; kind: string }): string {
  const what = e.task === 'transcription' ? 'A transcrição na nuvem parou' : 'O resumo na nuvem não foi gerado'
  const keep = e.task === 'transcription' ? ' A gravação e o que já foi transcrito estão salvos: use Transcrever para continuar.' : ' A transcrição está salva: use Gerar resumo para tentar de novo.'
  return `${what}: ${WHY[e.kind] ?? WHY.server}.${keep}`
}

/** A cloud job that stopped says why (no key, offline, limit…) and how to go on, once per meeting and job */
export function AiErrorToasts() {
  useEffect(() => {
    const said = new Set<string>()
    return window.yogurt.ai?.onError?.(e => {
      const id = `ai-${e.task}-${e.meetingId}-${e.kind}`
      if (said.has(id)) return
      said.add(id); setTimeout(() => said.delete(id), 60_000)
      toasts.add({ title: aiErrorText(e), timeout: 12_000, data: { testId: 'ai-error-toast' } })
    })
  }, [])
  return null
}
