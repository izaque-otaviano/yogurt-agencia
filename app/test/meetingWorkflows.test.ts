import { afterEach, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { exportBackup, importBackup } from '../src/main/backup'
import { enhancePrompt } from '../src/main/notes/enhance'
import { openStore, type Store } from '../src/main/store'
import { summaryInstruction, workflowInput, WORKFLOW_PROMPT_MAX } from '../src/shared/meetingWorkflows'

const profiles: Array<{ dir: string; store: Store }> = []

function profile() {
  const dir = mkdtempSync(join(tmpdir(), 'yogurt-workflows-'))
  const store = openStore(join(dir, 'yogurt.db'))
  profiles.push({ dir, store })
  return { dir, store }
}

afterEach(() => {
  for (const { dir, store } of profiles.splice(0)) {
    store.close()
    rmSync(dir, { recursive: true, force: true })
  }
})

it('keeps built-ins available and persists custom edits through reopening and reset', () => {
  const { store, dir } = profile()
  expect(store.workflows().filter(item => item.kind === 'template').map(item => item.id)).toEqual(['briefing', 'layout-review', 'delivery', 'kickoff', 'client-meeting'])
  const override = { kind: 'template' as const, name: 'Briefing de e-commerce', instruction: 'Inclua escopo e referências.' }
  const action = { kind: 'action' as const, name: 'Cobrar materiais', instruction: 'Liste as imagens que o cliente ficou de enviar.' }
  expect(store.saveWorkflow(override, 'briefing')).toBe(true)
  expect(store.saveWorkflow(action, 'briefing')).toBe(false)
  expect(store.saveWorkflow(action, 'missing')).toBe(false)
  expect(store.saveWorkflow(action)).toBe(true)

  const reopened = openStore(join(dir, 'yogurt.db'))
  try {
    expect(reopened.workflows().find(item => item.id === 'briefing')).toMatchObject({ ...override, builtIn: true, customized: true })
    const custom = reopened.workflows().find(item => item.name === action.name)!
    expect(custom).toMatchObject({ ...action, builtIn: false, customized: true })
    expect(reopened.removeWorkflow('briefing')).toBe(true)
    expect(reopened.workflows().find(item => item.id === 'briefing')).toMatchObject({ name: 'Briefing', customized: false })
    expect(reopened.removeWorkflow(custom.id)).toBe(true)
    expect(reopened.workflows().some(item => item.id === custom.id)).toBe(false)
  } finally { reopened.close() }
})

it('validates saved inputs and uses the entire saved template plus a one-time instruction', () => {
  expect(workflowInput({ kind: 'action', name: '   ', instruction: 'Ok' })).toBeUndefined()
  expect(workflowInput({ kind: 'action', name: 'Ok', instruction: 'x'.repeat(WORKFLOW_PROMPT_MAX + 1) })).toBeUndefined()
  expect(workflowInput({ kind: 'action', name: ' Ok ', instruction: ' Lista. ' })).toEqual({ kind: 'action', name: 'Ok', instruction: 'Lista.', description: '', scope: 'meeting' })
  const instruction = 'Use seções. '.repeat(50) + 'Inclua detalhes da entrega.'
  const prompt = enhancePrompt({ transcript: 'You: Entregar na sexta.', mine: '', attendees: [], title: 'Entrega', language: 'Portuguese', note: 'Inclua os prazos combinados.', template: instruction })
  expect(prompt).toContain(instruction)
  expect(prompt).toContain('Inclua os prazos combinados.')
  expect(summaryInstruction('Curto.')).toBe('Curto.')
})

it('restores saved templates and actions from backup while keeping local edits for existing IDs', async () => {
  const from = profile(), into = profile()
  const action = { kind: 'action' as const, name: 'Feedback consolidado', instruction: 'Separe por tela e liste as decisões.' }
  expect(from.store.saveWorkflow(action)).toBe(true)
  expect(from.store.saveWorkflow({ kind: 'template', name: 'Entrega externa', instruction: 'Liste os arquivos.' }, 'delivery')).toBe(true)
  expect(into.store.saveWorkflow({ kind: 'template', name: 'Entrega local', instruction: 'Liste os próximos passos.' }, 'delivery')).toBe(true)
  const zip = join(from.dir, 'workflow-backup.zip')
  await exportBackup({ db: from.store.db, meetingsDir: join(from.dir, 'meetings'), out: zip, appVersion: '0.3.79' })
  const restore = () => importBackup({ db: into.store.db, meetingsDir: join(into.dir, 'meetings'), zip })
  expect(await restore()).toMatchObject({ ok: true, added: 0, workflowsAdded: 1 })
  expect(into.store.workflows().find(item => item.name === action.name)).toMatchObject(action)
  expect(into.store.workflows().find(item => item.id === 'delivery')?.name).toBe('Entrega local')
  expect(await restore()).toEqual({ ok: true, added: 0, skipped: 0 })
})
