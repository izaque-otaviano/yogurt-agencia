import { language } from '../../shared/i18n'

/** Goma's meeting flow (send a recipe, tasks after a meeting, transcript hits), in English and Brazilian Portuguese */
const labels = {
  en: {
    gmail: 'Open in Gmail', mailto: 'Open in mail app', whatsapp: 'Open in WhatsApp',
    opening: 'Opening…', opened: 'Opened as a draft. Nothing was sent.',
    cut: 'The text was too long for the link: a shortened version opened and the full text was copied.',
    openFailed: "Goma couldn't open it. Copy the text instead.",
    sendHint: 'Opens your own app with the draft. Nothing is sent from Goma.',
    tasksFound: (n: number) => `${n} task${n === 1 ? '' : 's'} found`,
    tasksHint: 'From the transcript. Choose what goes to the project.',
    addSelected: 'Add selected', adding: 'Adding…', notNow: 'Not now',
    whichFolder: 'Which folder?', chooseFolder: 'Choose a folder', noFolders: 'Create a client folder to keep tasks.',
    added: (n: number, folder: string) => `${n} task${n === 1 ? '' : 's'} added to ${folder}`,
    addFailed: "Couldn't add the tasks. Try again.", by: 'by', due: 'due',
    inTranscripts: 'In transcripts', playFrom: (time: string) => `Play from ${time}`, playMatch: 'Play from this line', decided: 'Decided',
  },
  'pt-BR': {
    gmail: 'Abrir no Gmail', mailto: 'Abrir no app de e-mail', whatsapp: 'Abrir no WhatsApp',
    opening: 'Abrindo…', opened: 'Aberto como rascunho. Nada foi enviado.',
    cut: 'O texto era longo demais para o link: abrimos uma versão encurtada e copiamos o texto completo.',
    openFailed: 'O Goma não conseguiu abrir. Copie o texto.',
    sendHint: 'Abre o seu próprio app com o rascunho. O Goma não envia nada.',
    tasksFound: (n: number) => `${n} ${n === 1 ? 'tarefa encontrada' : 'tarefas encontradas'}`,
    tasksHint: 'Tiradas da transcrição. Escolha o que vai para o projeto.',
    addSelected: 'Adicionar selecionadas', adding: 'Adicionando…', notNow: 'Agora não',
    whichFolder: 'Em qual pasta?', chooseFolder: 'Escolha uma pasta', noFolders: 'Crie uma pasta de cliente para guardar tarefas.',
    added: (n: number, folder: string) => `${n} ${n === 1 ? 'tarefa adicionada' : 'tarefas adicionadas'} em ${folder}`,
    addFailed: 'Não deu para adicionar as tarefas. Tente de novo.', by: 'com', due: 'até',
    inTranscripts: 'Nas transcrições', playFrom: (time: string) => `Tocar a partir de ${time}`, playMatch: 'Tocar desta linha', decided: 'Decidido',
  },
}
export function flowLabels() { return labels[language() === 'pt-BR' ? 'pt-BR' : 'en'] }
