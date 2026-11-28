import { language } from '../../shared/i18n'
import type { TrackVerdict } from '../../shared/audioCheck'

/** Goma: the audio check of a meeting (Note menu → Diagnóstico do áudio) */
const tables = {
  en: {
    menu: 'Audio check', title: 'Audio check', description: 'Measured from the saved recording. A transcript from every AI that comes out poor usually starts with a recording that is silent, very quiet or clipped.',
    loading: 'Measuring…', failed: 'The audio could not be measured.', retry: 'Try again', none: 'No audio was saved for this meeting.',
    me: 'Your microphone', them: 'Call audio', length: 'Length', peak: 'Peak', sound: 'With sound', level: 'Voice level', clipped: 'Distorted',
    verdict: { missing: 'No file for this track.', empty: 'Almost empty: less than a second was recorded.', silent: 'Silent: nothing was picked up. Check the microphone (or the call audio) in Settings → Recording and that the call is playing through the speakers or headphones Goma listens to.', quiet: 'Very quiet: raise the microphone level in the system settings, or speak closer to it.', clipped: 'Distorted: the level is too high. Lower the microphone level in the system settings.', ok: 'Looks fine.' } satisfies Record<TrackVerdict, string>,
    close: 'Close',
  },
  'pt-BR': {
    menu: 'Diagnóstico do áudio', title: 'Diagnóstico do áudio', description: 'Medido na gravação salva. Quando a transcrição sai ruim em todas as IAs, o problema costuma estar na gravação: silenciosa, muito baixa ou distorcida.',
    loading: 'Medindo…', failed: 'Não foi possível medir o áudio.', retry: 'Tentar de novo', none: 'Nenhum áudio foi salvo nesta reunião.',
    me: 'Seu microfone', them: 'Áudio da chamada', length: 'Duração', peak: 'Pico', sound: 'Com som', level: 'Nível da voz', clipped: 'Distorcido',
    verdict: { missing: 'Não há arquivo para esta trilha.', empty: 'Quase vazio: menos de um segundo foi gravado.', silent: 'Silêncio: nada foi captado. Confira o microfone (ou o áudio da chamada) em Ajustes → Gravação e se a chamada está tocando nos alto-falantes ou fones que o Goma escuta.', quiet: 'Muito baixo: aumente o volume do microfone nas configurações do sistema, ou fale mais perto dele.', clipped: 'Distorcido: o nível está alto demais. Diminua o volume do microfone nas configurações do sistema.', ok: 'Parece bom.' } satisfies Record<TrackVerdict, string>,
    close: 'Fechar',
  },
}
export const audioCheckLabels = () => (language() === 'pt-BR' ? tables['pt-BR'] : tables.en)
