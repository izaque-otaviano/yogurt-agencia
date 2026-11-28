import { afterEach, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { openStore, type Store } from '../src/main/store'
import {
  defaultWorkflows, RECIPE_RULES, recipeInstruction, recipeQuestion, workflowInput,
  WORKFLOW_DESCRIPTION_MAX, WORKFLOW_PROMPT_MAX,
} from '../src/shared/meetingWorkflows'

const dirs: string[] = []
const stores: Store[] = []
const dir = () => { const d = mkdtempSync(join(tmpdir(), 'yogurt-recipes-')); dirs.push(d); return d }
const open = (path: string) => { const s = openStore(path); stores.push(s); return s }
afterEach(() => {
  stores.splice(0).forEach(s => s.close())
  dirs.splice(0).forEach(d => rmSync(d, { recursive: true, force: true }))
})

it('adds description and scope to a database from before recipes, keeping its rows as one-meeting recipes', () => {
  const path = join(dir(), 'yogurt.db')
  const old = new DatabaseSync(path)
  old.exec(`CREATE TABLE meeting_workflows (id TEXT PRIMARY KEY, kind TEXT NOT NULL CHECK (kind IN ('template', 'action')),
    name TEXT NOT NULL, instruction TEXT NOT NULL)`)
  old.prepare('INSERT INTO meeting_workflows (id, kind, name, instruction) VALUES (?, ?, ?, ?)').run('mine', 'action', 'Cobrar materiais', 'Liste o que falta.')
  old.prepare('INSERT INTO meeting_workflows (id, kind, name, instruction) VALUES (?, ?, ?, ?)').run('ticket', 'action', 'Ticket da agência', 'Use Contexto e Ajustes.')
  old.close()

  const store = open(path)
  const cols = (store.db.prepare('PRAGMA table_info(meeting_workflows)').all() as Array<{ name: string }>).map(c => c.name)
  expect(cols).toEqual(expect.arrayContaining(['description', 'scope']))
  expect(store.workflows().find(w => w.id === 'mine')).toMatchObject({ name: 'Cobrar materiais', description: '', scope: 'meeting', builtIn: false })
  // an edited built-in keeps its own name and prompt, and the built-in's description until it has one
  const ticket = store.workflows().find(w => w.id === 'ticket')!
  expect(ticket).toMatchObject({ name: 'Ticket da agência', scope: 'meeting', builtIn: true, customized: true })
  expect(ticket.description).toBe(defaultWorkflows.find(w => w.id === 'ticket')!.description)
})

it('saves a recipe’s description and scope; templates always run on one meeting', () => {
  const store = open(join(dir(), 'yogurt.db'))
  const input = workflowInput({ kind: 'action', name: 'Semana', description: '  Tudo da   semana ', scope: 'multiple', instruction: 'Resuma a semana.' })!
  expect(input).toEqual({ kind: 'action', name: 'Semana', description: 'Tudo da semana', scope: 'multiple', instruction: 'Resuma a semana.' })
  expect(store.saveWorkflow(input)).toBe(true)
  expect(store.workflows().find(w => w.name === 'Semana')).toMatchObject({ description: 'Tudo da semana', scope: 'multiple' })
  expect(workflowInput({ kind: 'template', name: 'Kick', scope: 'multiple', instruction: 'Seções.' })?.scope).toBe('meeting')
  expect(store.saveWorkflow({ kind: 'template', name: 'Kick', instruction: 'Seções.', scope: 'multiple' }, 'kickoff')).toBe(true)
  expect(store.workflows().find(w => w.id === 'kickoff')).toMatchObject({ name: 'Kick', scope: 'meeting', customized: true })
  // changing a built-in's scope is kept
  expect(store.saveWorkflow({ kind: 'action', name: 'Decisões', instruction: 'Liste as decisões.', scope: 'multiple' }, 'decisions')).toBe(true)
  expect(store.workflows().find(w => w.id === 'decisions')?.scope).toBe('multiple')
})

it('rejects bad scopes and over-long descriptions, and defaults what older callers leave out', () => {
  expect(workflowInput({ kind: 'action', name: 'A', instruction: 'B', scope: 'all' })).toBeUndefined()
  expect(workflowInput({ kind: 'action', name: 'A', instruction: 'B', description: 3 })).toBeUndefined()
  expect(workflowInput({ kind: 'action', name: 'A', instruction: 'B', description: 'x'.repeat(WORKFLOW_DESCRIPTION_MAX + 1) })).toBeUndefined()
  expect(workflowInput({ kind: 'action', name: 'A', instruction: 'B' })).toEqual({ kind: 'action', name: 'A', instruction: 'B', description: '', scope: 'meeting' })
})

it('ships the agency recipes and templates in pt-BR, every recipe saying the rules', () => {
  const names = (kind: 'template' | 'action', scope?: 'meeting' | 'multiple') =>
    defaultWorkflows.filter(w => w.kind === kind && (!scope || w.scope === scope)).map(w => w.name)
  expect(names('template')).toEqual(expect.arrayContaining(['Briefing', 'Revisão de layout', 'Kickoff', 'Reunião com cliente']))
  expect(names('action', 'meeting')).toEqual(expect.arrayContaining(['Extrair briefing', 'Ajustes pedidos', 'Decisões', 'Tarefas',
    'Mudanças de escopo', 'E-mail de follow-up', 'Mensagem para WhatsApp']))
  expect(names('action', 'multiple')).toEqual(['Resumo da semana do cliente', 'Pendências em aberto'])
  expect(new Set(defaultWorkflows.map(w => w.id)).size).toBe(defaultWorkflows.length)
  for (const w of defaultWorkflows) {
    // each built-in is a valid, editable copy
    expect(workflowInput(w)).toEqual({ kind: w.kind, name: w.name, instruction: w.instruction, description: w.description, scope: w.scope })
    expect(w.instruction.length).toBeLessThanOrEqual(WORKFLOW_PROMPT_MAX)
    if (w.kind !== 'action') continue
    expect(w.instruction).toContain(RECIPE_RULES)
    expect(w.description).not.toBe('')
  }
  expect(RECIPE_RULES).toMatch(/nunca invente/)
  expect(RECIPE_RULES).toMatch(/responsáveis e prazos somente quando foram ditos/)
  expect(RECIPE_RULES).toMatch(/português do Brasil/)
})

it('builds a recipe’s prompt with the rules once, and its Ask question named after it', () => {
  expect(recipeInstruction({ instruction: ' Liste as decisões. ' })).toBe(`Liste as decisões.\n\n${RECIPE_RULES}`)
  const builtIn = defaultWorkflows.find(w => w.id === 'tasks')!
  expect(recipeInstruction(builtIn)).toBe(builtIn.instruction)
  expect(recipeInstruction(builtIn).split(RECIPE_RULES)).toHaveLength(2)
  const week = defaultWorkflows.find(w => w.id === 'client-week')!
  const question = recipeQuestion(week)
  expect(question.startsWith('Resumo da semana do cliente: ')).toBe(true)
  expect(question).toContain(RECIPE_RULES)
  // fits what Ask takes
  expect(question.length).toBeLessThanOrEqual(4000)
})
