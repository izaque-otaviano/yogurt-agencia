import { language } from '../../shared/i18n'
import type { TrackVerdict } from '../../shared/audioCheck'
import type { WarnCode } from '../../main/capture'

/** Goma: the live meter while recording, its "can't hear" chip, and Ajustes → Gravação → Testar gravação */
const tables = {
  en: {
    me: 'Your microphone', them: 'Call audio', meter: 'Sound levels',
    silent: { me: 'I can’t hear your microphone', them: 'I can’t hear the call' },
    silentFix: 'Check in Settings', silentDetail: 'Nothing has come in for over 20 seconds.',
    test: 'Test recording', testDescription: 'Records 10 seconds with your microphone and call audio, then tells you if anything needs fixing. Nothing is saved.',
    testHow: 'Speak normally and play something on the computer (a video, say) so the call audio is tested too.',
    start: 'Test now', again: 'Test again', cancel: 'Stop', skip: 'Not now', continue: 'Continue',
    recording: 'Recording… {s} s', busy: 'Available when the meeting being recorded ends.',
    failed: 'The test couldn’t record. Try again.', cancelled: 'The test was stopped.',
    allGood: 'Both sides came through well. Your meetings should transcribe fine.',
    sound: 'With sound', level: 'Voice level',
    verdict: {
      me: {
        missing: 'Nothing came from the microphone. Check that Goma can use the microphone (Settings → Recording) and that one is plugged in.',
        empty: 'Almost nothing came from the microphone. Check the microphone chosen under the note and try again.',
        silent: 'Silent: the microphone picked up nothing. Pick the right microphone under the note, check it isn’t muted, and that Goma can use it (Settings → Recording).',
        quiet: 'Very quiet: raise the microphone level in the system settings, or speak closer to it.',
        clipped: 'Distorted: the level is too high. Lower the microphone level in the system settings.',
        ok: 'Your microphone sounds good.',
      },
      them: {
        missing: 'No call audio was recorded. Check that Goma can record the computer’s sound (Settings → Recording).',
        empty: 'Almost no call audio came in. Try again with something playing on the computer.',
        silent: 'Silent: nothing playing on the computer was heard. Play a video during the test; if it stays silent, check that Goma can record the computer’s sound (Settings → Recording) and that the sound goes to the speakers or headphones you use.',
        quiet: 'Very quiet: raise the computer’s volume or the call app’s volume.',
        clipped: 'Distorted: the computer’s sound is too loud. Lower the volume a little.',
        ok: 'The call audio sounds good.',
      },
    } satisfies Record<'me' | 'them', Record<TrackVerdict, string>>,
    warn: {
      'no-mic': 'Microphone access is off.', 'no-system-audio': 'Goma can’t record the computer’s sound.',
      'mic-gone': 'The chosen microphone wasn’t found, so Auto was used.', 'device-changed': '',
    } satisfies Record<WarnCode, string>,
    onboardingTitle: 'Test your recording', onboardingText: 'Ten seconds to check that Goma hears you and the call well, before your first meeting. Nothing is saved.',
  },
  'pt-BR': {
    me: 'Seu microfone', them: 'Áudio da chamada', meter: 'Níveis de som',
    silent: { me: 'Não estou ouvindo seu microfone', them: 'Não estou ouvindo a chamada' },
    silentFix: 'Ver em Ajustes', silentDetail: 'Nada chegou há mais de 20 segundos.',
    test: 'Testar gravação', testDescription: 'Grava 10 segundos com seu microfone e o áudio da chamada e diz se algo precisa de ajuste. Nada é salvo.',
    testHow: 'Fale normalmente e toque algo no computador (um vídeo, por exemplo) para testar também o áudio da chamada.',
    start: 'Testar agora', again: 'Testar de novo', cancel: 'Parar', skip: 'Agora não', continue: 'Continuar',
    recording: 'Gravando… {s} s', busy: 'Disponível quando a reunião em gravação terminar.',
    failed: 'Não foi possível gravar o teste. Tente de novo.', cancelled: 'O teste foi interrompido.',
    allGood: 'Os dois lados chegaram bem. Suas reuniões devem ser transcritas sem problema.',
    sound: 'Com som', level: 'Nível da voz',
    verdict: {
      me: {
        missing: 'Nada veio do microfone. Confira se o Goma pode usar o microfone (Ajustes → Gravação) e se há um conectado.',
        empty: 'Quase nada veio do microfone. Confira o microfone escolhido embaixo da nota e tente de novo.',
        silent: 'Silêncio: o microfone não captou nada. Escolha o microfone certo embaixo da nota, veja se ele não está mudo e se o Goma pode usá-lo (Ajustes → Gravação).',
        quiet: 'Muito baixo: aumente o volume do microfone nas configurações do sistema, ou fale mais perto dele.',
        clipped: 'Distorcido: o nível está alto demais. Diminua o volume do microfone nas configurações do sistema.',
        ok: 'Seu microfone está bom.',
      },
      them: {
        missing: 'O áudio da chamada não foi gravado. Confira se o Goma pode gravar o som do computador (Ajustes → Gravação).',
        empty: 'Quase nada do áudio da chamada chegou. Tente de novo com algo tocando no computador.',
        silent: 'Silêncio: nada do que toca no computador foi ouvido. Toque um vídeo durante o teste; se continuar em silêncio, confira se o Goma pode gravar o som do computador (Ajustes → Gravação) e se o som sai pelos alto-falantes ou fones que você usa.',
        quiet: 'Muito baixo: aumente o volume do computador ou do app da chamada.',
        clipped: 'Distorcido: o som do computador está alto demais. Diminua um pouco o volume.',
        ok: 'O áudio da chamada está bom.',
      },
    } satisfies Record<'me' | 'them', Record<TrackVerdict, string>>,
    warn: {
      'no-mic': 'O acesso ao microfone está desligado.', 'no-system-audio': 'O Goma não consegue gravar o som do computador.',
      'mic-gone': 'O microfone escolhido não foi encontrado; foi usado o Automático.', 'device-changed': '',
    } satisfies Record<WarnCode, string>,
    onboardingTitle: 'Teste sua gravação', onboardingText: 'Dez segundos para conferir se o Goma ouve bem você e a chamada, antes da primeira reunião. Nada é salvo.',
  },
}
export const recordingCheckLabels = () => (language() === 'pt-BR' ? tables['pt-BR'] : tables.en)
