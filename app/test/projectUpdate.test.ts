import { expect, it } from 'vitest'
import { openStore } from '../src/main/store'
import { formatProjectUpdate } from '../src/shared/projectUpdate'

it('formats project records into WhatsApp sections with explicit deadlines', () => {
  const text = formatProjectUpdate({
    name: 'Padaria Aurora',
    approvals: [{ title: 'Home', version: 'V2' }],
    tasks: [
      { title: 'Publicar a vitrine', status: 'done', due: '2026-11-30' },
      { title: 'Ajustar os cards', status: 'doing', due: '2026-11-27' },
      { title: 'Revisar o checkout', status: 'open', due: '' },
      { title: 'Enviar\nas fotos', status: 'waiting', due: '2026-12-02' },
    ],
  }, 'pt-BR')
  expect(text).toBe([
    'Olá! Segue a atualização do projeto Padaria Aurora.',
    '*Aprovado*\n• Home · V2',
    '*Concluído*\n• Publicar a vitrine',
    '*Em andamento*\n• Ajustar os cards — prazo em 27/11/2026',
    '*Próximos passos*\n• Revisar o checkout',
    '*Aguardando retorno de vocês*\n• Enviar as fotos — prazo em 02/12/2026',
  ].join('\n\n'))
  expect(formatProjectUpdate({ name: 'Loja', approvals: [], tasks: [] }, 'pt-BR')).toBe('')
  expect(formatProjectUpdate({
    name: 'Loja', approvals: [], tasks: [{ title: 'Receber fotos', status: 'open', due: '2026-02-31' }],
  }, 'pt-BR')).toBe('Olá! Segue a atualização do projeto Loja.\n\n*Próximos passos*\n• Receber fotos')
})

it('combines tasks and current approvals across meetings from one project, returning only shareable fields', () => {
  const store = openStore(':memory:')
  try {
    const project = store.createFolder('Padaria Aurora'), other = store.createFolder('Outro cliente')
    const meeting = (title: string, at: number) => store.createMeeting({
      title, startedAt: at, endedAt: at + 100, state: 'done', app: null, eventId: null, attendees: [],
    })
    const first = meeting('Revisão interna', 1000), second = meeting('Revisão final', 2000), outside = meeting('Outro projeto', 3000)
    const base = { title: 'Home', version: 'V1', approvedBy: 'Nome interno', atMs: null, snapshotId: null, supersedesId: null }
    expect(store.recordProjectApproval('first', project.id, first.id, base)).toBe(true)
    expect(store.recordProjectApproval('second', project.id, second.id, { ...base, version: 'V2', supersedesId: 'first' })).toBe(true)
    expect(store.recordProjectApproval('third', other.id, outside.id, { ...base, title: 'Catálogo externo' })).toBe(true)
    for (const [folderId, meetingId, title, due] of [
      [project.id, first.id, 'Subir banner', '2026-11-27'],
      [project.id, second.id, 'Revisar menu', ''],
      [other.id, outside.id, 'Tarefa de outro cliente', '2026-11-27'],
    ]) {
      expect(store.saveProjectTask(folderId, { title, due, meetingId, atMs: null, owner: 'Responsável interno' })).toBe(true)
    }
    store.setProjectTaskStatus(project.id, store.projectTasks(project.id)[0].id, 'doing')
    expect(store.projectUpdate(project.id)).toEqual({
      name: 'Padaria Aurora',
      approvals: [{ title: 'Home', version: 'V2' }],
      tasks: [
        { title: 'Subir banner', status: 'doing', due: '2026-11-27' },
        { title: 'Revisar menu', status: 'open', due: '' },
      ],
    })
    expect(store.projectUpdate('missing')).toBeUndefined()
  } finally { store.close() }
})
