import { afterEach, describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { openStore, type Store } from '../src/main/store'
import { buildDraftUrl, draftRecipients, draftSendKinds, draftText, isAllowedDraftUrl, splitEmailDraft, DRAFT_URL_LIMITS } from '../src/shared/draftSend'
import { briefLine, matchEventFolder } from '../src/shared/reminderBrief'
import { reminderBrief } from '../src/main/meetingReminders'
import { quickTaskEdits, quickTaskFolder, quickTaskMeta, type TaskSuggestion } from '../src/shared/taskSuggestions'
import { transcriptJump, transcriptLineQuery } from '../src/shared/transcriptSearch'
import { setLanguage } from '../src/shared/i18n'
import type { MeetingBrief, ProjectTask } from '../src/shared/projectTasks'

const profiles: Array<{ dir: string; store: Store }> = []
afterEach(() => {
  for (const { dir, store } of profiles.splice(0)) { store.close(); rmSync(dir, { recursive: true, force: true }) }
})
function profile() {
  const dir = mkdtempSync(join(tmpdir(), 'goma-flow-'))
  const store = openStore(join(dir, 'yogurt.db'))
  profiles.push({ dir, store })
  return store
}

describe('recipe results opened as drafts', () => {
  it('offers Gmail and the mail app for the follow-up, WhatsApp for the message, nothing for other recipes', () => {
    expect(draftSendKinds('followup-email')).toEqual(['gmail', 'mailto'])
    expect(draftSendKinds('whatsapp')).toEqual(['whatsapp'])
    expect(draftSendKinds('figma')).toEqual([])
  })

  it('sends to the other attendees only, once each, with no address that could add a field', () => {
    const to = draftRecipients([
      { email: 'Marina@EstudioNorte.com.br' }, { email: 'eu@agencia.com' }, { email: 'marina@estudionorte.com.br' },
      { email: null }, { email: 'carlos@estudionorte.com.br?cc=x@evil.com' }, { email: 'a b@c.com' }, { email: 'rafa.dias+obra@gmail.com' },
    ], ['EU@agencia.com', null])
    expect(to).toEqual(['marina@estudionorte.com.br', 'rafa.dias+obra@gmail.com'])
  })

  it('takes the subject from an "Assunto:" line and leaves the rest as the body', () => {
    expect(splitEmailDraft('**Assunto:** Próximos passos da home\n\nOlá, Marina!\nSegue o resumo.', 'Reunião')).toEqual({
      subject: 'Próximos passos da home', body: 'Olá, Marina!\nSegue o resumo.' })
    expect(splitEmailDraft('Olá, Marina!', 'Revisão da home')).toEqual({ subject: 'Revisão da home', body: 'Olá, Marina!' })
  })

  it('writes Markdown bold the way each app does', () => {
    expect(draftText('whatsapp', '## Resumo\nA home vai ao ar na **terça**.')).toBe('Resumo\nA home vai ao ar na *terça*.')
    expect(draftText('gmail', 'A home vai ao ar na **terça**.\r\n')).toBe('A home vai ao ar na terça.')
  })

  it('encodes every field into the exact Gmail, mailto and wa.me links', () => {
    const d = { to: ['marina@estudionorte.com.br', 'carlos@estudionorte.com.br'], subject: 'Versão 2 & próximos passos', body: 'Olá!\nTudo certo? #1 100%' }
    const gmail = buildDraftUrl('gmail', d)
    expect(gmail.truncated).toBe(false)
    expect(gmail.url).toBe('https://mail.google.com/mail/?view=cm&fs=1&to=marina@estudionorte.com.br,carlos@estudionorte.com.br'
      + '&su=Vers%C3%A3o%202%20%26%20pr%C3%B3ximos%20passos&body=Ol%C3%A1!%0ATudo%20certo%3F%20%231%20100%25')
    const parsed = new URL(gmail.url)
    expect(parsed.searchParams.get('su')).toBe(d.subject)
    expect(parsed.searchParams.get('body')).toBe(d.body)
    expect(buildDraftUrl('mailto', d).url).toBe('mailto:marina@estudionorte.com.br,carlos@estudionorte.com.br'
      + '?subject=Vers%C3%A3o%202%20%26%20pr%C3%B3ximos%20passos&body=Ol%C3%A1!%0D%0ATudo%20certo%3F%20%231%20100%25')
    const wa = buildDraftUrl('whatsapp', d)
    expect(wa.url).toBe('https://wa.me/?text=Ol%C3%A1!%0ATudo%20certo%3F%20%231%20100%25')
    expect(new URL(wa.url).searchParams.get('text')).toBe(d.body)
  })

  it('cuts a long body on a whole character, with an ellipsis, so the link fits', () => {
    const body = 'Próximos passos 🍝 '.repeat(800)
    for (const kind of ['gmail', 'mailto', 'whatsapp'] as const) {
      const { url, truncated } = buildDraftUrl(kind, { to: ['marina@estudionorte.com.br'], subject: 'Resumo', body })
      expect(truncated).toBe(true)
      expect(url.length).toBeLessThanOrEqual(DRAFT_URL_LIMITS[kind])
      expect(url.length).toBeGreaterThan(DRAFT_URL_LIMITS[kind] - 40)
      expect(() => decodeURIComponent(url.split(kind === 'whatsapp' ? 'text=' : 'body=')[1])).not.toThrow()
      expect(decodeURIComponent(url.split(kind === 'whatsapp' ? 'text=' : 'body=')[1]).endsWith('…')).toBe(true)
    }
  })

  it('opens only Gmail compose, wa.me and mailto links', () => {
    expect(isAllowedDraftUrl(buildDraftUrl('gmail', { body: 'oi' }).url)).toBe(true)
    expect(isAllowedDraftUrl(buildDraftUrl('whatsapp', { body: 'oi' }).url)).toBe(true)
    expect(isAllowedDraftUrl(buildDraftUrl('mailto', { to: ['a@b.com'], body: 'oi' }).url)).toBe(true)
    for (const url of ['https://mail.google.com.evil.com/mail/?view=cm', 'http://wa.me/?text=oi', 'https://wa.me/5511999?text=oi',
      'https://user@wa.me/?text=oi', 'https://mail.google.com/mail/u/0/#inbox', 'https://mail.google.com:8443/mail/?view=cm',
      'file:///etc/passwd', 'javascript:alert(1)', 'mailto:a@b.com?body=<script>', 'https://evil.com/?https://wa.me/']) {
      expect(isAllowedDraftUrl(url)).toBe(false)
    }
  })
})

describe('the brief in a meeting reminder', () => {
  const task = (title: string, status: ProjectTask['status'] = 'open'): ProjectTask =>
    ({ id: title, title, owner: '', due: '', meetingId: null, atMs: null, status })
  const recent = (approvals: string[], decisions: string[] = []): MeetingBrief['recent'][number] =>
    ({ source: { n: 1, meetingId: 'm', title: 'Revisão', startedAt: 1, atMs: null }, approvals, decisions })

  it('says how many open tasks there are and what was decided last time', () => {
    const brief: MeetingBrief = { tasks: [task('a'), task('b'), task('c', 'waiting')], recent: [recent([], ['Seguir com a versão 2']), recent(['Antiga'])] }
    expect(briefLine(brief, 'Estúdio Norte', 'pt-BR')).toBe('3 pendências com Estúdio Norte · última reunião: Seguir com a versão 2')
    expect(briefLine({ tasks: [task('a')], recent: [] }, 'Estúdio Norte', 'pt-BR')).toBe('1 pendência com Estúdio Norte')
    expect(briefLine({ tasks: [], recent: [recent(['Home aprovada'], ['Outra'])] }, 'Ateliê Íris', 'pt-BR')).toBe('Ateliê Íris · última reunião: Home aprovada')
    expect(briefLine({ tasks: [task('a'), task('b')], recent: [] }, 'Vita', 'en')).toBe('2 open tasks with Vita')
  })

  it('has nothing to say without tasks or decisions, and stays short', () => {
    expect(briefLine({ tasks: [], recent: [recent([])] }, 'Estúdio Norte', 'pt-BR')).toBeNull()
    expect(briefLine({ tasks: [task('x', 'done')], recent: [] }, 'Estúdio Norte', 'pt-BR')).toBeNull()
    const line = briefLine({ tasks: [task('a')], recent: [recent(['decidido '.repeat(40)])] }, 'Estúdio Norte', 'pt-BR')!
    expect(Array.from(line).length).toBeLessThanOrEqual(120)
    expect(line.endsWith('…')).toBe(true)
  })

  it('finds the client folder by people, then company, then the title; a tie is no answer', () => {
    const folders = [
      { id: 'lume', name: 'Estúdio Norte', emails: ['marina@estudionorte.com.br', 'eu@agencia.com'] },
      { id: 'iris', name: 'Ateliê Íris', emails: ['paula@atelieriris.com.br', 'rafa@gmail.com'] },
    ]
    const own = ['eu@agencia.com']
    expect(matchEventFolder({ title: 'Alinhamento', attendees: [{ email: 'Marina@estudionorte.com.br' }, { email: 'eu@agencia.com' }] }, folders, own)).toBe('lume')
    expect(matchEventFolder({ title: 'Alinhamento', attendees: [{ email: 'novo@atelieriris.com.br' }] }, folders, own)).toBe('iris')
    // a personal address says nothing about the company
    expect(matchEventFolder({ title: 'Café', attendees: [{ email: 'outro@gmail.com' }] }, folders, own)).toBeNull()
    expect(matchEventFolder({ title: 'Revisão do site — atelie iris', attendees: [] }, folders, own)).toBe('iris')
    // the person themself in both folders points to neither
    expect(matchEventFolder({ title: 'Interna', attendees: [{ email: 'eu@agencia.com' }] }, folders, own)).toBeNull()
    expect(matchEventFolder({ title: 'Lume e Vita', attendees: [{ email: 'marina@estudionorte.com.br' }, { email: 'paula@atelieriris.com.br' }] }, folders, own)).toBeNull()
  })

  it('reads the brief of the matched folder from the store, before the meeting starts', () => {
    const store = profile()
    const folder = store.createFolder('Estúdio Norte')
    const past = store.createMeeting({ title: 'Revisão da home', startedAt: 1000, endedAt: 2000, eventId: null, app: null, state: 'done',
      attendees: [{ name: 'Marina', email: 'marina@estudionorte.com.br' }] })
    store.addToFolder(folder.id, past.id)
    store.setNotes(past.id, { enhanced: '## Decisões\n- Seguir com a versão 2\n## Próximos passos\n- Fotos' })
    store.saveProjectTask(folder.id, { title: 'Enviar fotos', owner: 'Marina', due: '', meetingId: past.id, atMs: null })
    store.saveProjectTask(folder.id, { title: 'Ajustar menu', owner: '', due: '', meetingId: past.id, atMs: null })
    const event = { title: 'Alinhamento semanal', start: 5000, attendees: [{ name: 'Marina', email: 'marina@estudionorte.com.br' }], ownEmail: null }
    const d = { folders: () => store.folderEvidence(), brief: (id: string, before: number) => store.meetingBrief(id, before), ownEmails: () => [], language: 'pt-BR' }
    expect(reminderBrief(event, d)).toEqual({ folderId: folder.id, line: '2 pendências com Estúdio Norte · última reunião: Seguir com a versão 2' })
    // the prepared note's own folder wins; an event about no one known says nothing
    expect(reminderBrief({ ...event, attendees: [] }, { ...d, noteFolders: () => [folder.id] })?.folderId).toBe(folder.id)
    expect(reminderBrief({ ...event, attendees: [{ name: 'X', email: 'x@outra.com' }] }, d)).toBeNull()
    expect(reminderBrief(event, { ...d, folders: () => { throw new Error('db') } })).toBeNull()
  })
})

describe('tasks after a meeting, in one click', () => {
  const item = (key: string, title: string, extra: Partial<TaskSuggestion> = {}): TaskSuggestion =>
    ({ key, title, owner: '', due: '', deadline: '', atMs: 0, excerpt: '', ...extra })

  it('turns the checked suggestions into reviewed tasks, showing owner and deadline only when stated', () => {
    const items = [item('k1', ' Trocar o banner ', { owner: 'Ana', due: '2026-11-27', deadline: 'até sexta' }), item('k2', 'Enviar fotos'), item('k3', '  ')]
    expect(quickTaskEdits(items, new Set(['k1', 'k3']))).toEqual([{ key: 'k1', title: 'Trocar o banner', owner: 'Ana', due: '2026-11-27' }])
    expect(quickTaskEdits(items, new Set())).toEqual([])
    expect(quickTaskMeta(items[0])).toEqual({ owner: 'Ana', deadline: 'até sexta' })
    expect(quickTaskMeta(items[1])).toEqual({})
    expect(quickTaskMeta(item('k', 't', { due: '2026-12-02' }))).toEqual({ deadline: '2026-12-02' })
    expect(quickTaskFolder([{ id: 'a' }])).toBe('a')
    expect(quickTaskFolder([])).toBeNull()
    expect(quickTaskFolder([{ id: 'a' }, { id: 'b' }])).toBeNull()
  })

  it('saves the selection as the folder\'s project tasks through the existing approval', () => {
    const store = profile()
    const folder = store.createFolder('Estúdio Norte')
    const meeting = store.createMeeting({ title: 'Revisão', startedAt: 1000, endedAt: 9000, eventId: null, app: null, state: 'done', attendees: [] })
    store.addSegments([
      { meetingId: meeting.id, track: 'them', startMs: 300, endMs: 2000, text: 'Ana troca o banner até sexta.', speaker: 'Ana' },
      { meetingId: meeting.id, track: 'them', startMs: 2100, endMs: 4000, text: 'Vou enviar as fotos amanhã.', speaker: 'Ana' },
    ])
    const items = [
      item('k1', 'Trocar o banner', { owner: 'Ana', atMs: 300, excerpt: 'Ana troca o banner até sexta.' }),
      item('k2', 'Enviar fotos', { atMs: 2100, excerpt: 'Vou enviar as fotos amanhã.' }),
    ]
    store.setTaskSuggestions(meeting.id, 'v1', items)
    expect(store.approveTaskSuggestions(meeting.id, folder.id, quickTaskEdits(items, new Set(['k1'])))).toBe(true)
    expect(store.projectTasks(folder.id)).toMatchObject([{ title: 'Trocar o banner', owner: 'Ana', meetingId: meeting.id, atMs: 300 }])
    expect(store.foldersOf(meeting.id).map(f => f.id)).toEqual([folder.id])
    // what was added leaves the card; the rest stays to choose later
    expect(store.taskSuggestionBatch(meeting.id)?.items.map(i => i.key)).toEqual(['k2'])
  })
})

describe('transcript search with an audio jump', () => {
  it('builds a safe prefix query from what was typed', () => {
    expect(transcriptLineQuery('versão dois')).toBe('"versão" "dois"*')
    expect(transcriptLineQuery('"x" OR y*')).toBe('"x" "or" "y"*')
    expect(transcriptLineQuery(' a ')).toBeNull()
    expect(transcriptLineQuery('—')).toBeNull()
  })

  it('finds lines across meetings, accents and case folded, newest first, without hidden or trashed lines', () => {
    const store = profile()
    const folder = store.createFolder('Estúdio Norte')
    const older = store.createMeeting({ title: 'Kickoff', startedAt: 1000, endedAt: 2000, eventId: null, app: null, state: 'done', attendees: [] })
    const newer = store.createMeeting({ title: 'Revisão da home', startedAt: 5000, endedAt: 9000, eventId: null, app: null, state: 'done', attendees: [] })
    const gone = store.createMeeting({ title: 'Apagada', startedAt: 7000, endedAt: 8000, eventId: null, app: null, state: 'done', attendees: [] })
    store.addToFolder(folder.id, newer.id)
    store.addSegments([
      { meetingId: older.id, track: 'them', startMs: 1500, endMs: 3000, text: 'A reunião de cardápio ficou para quinta.', speaker: 'Marina' },
      { meetingId: newer.id, track: 'me', startMs: 62_000, endMs: 65_000, text: 'Gostei da VERSAO dois, pode seguir com a reuniao.', speaker: null },
      { meetingId: newer.id, track: 'them', startMs: 70_000, endMs: 72_000, text: 'eco da reunião', speaker: null },
      { meetingId: gone.id, track: 'them', startMs: 10, endMs: 20, text: 'reunião apagada', speaker: null },
    ])
    store.db.prepare('UPDATE segments SET hidden = 1 WHERE start_ms = 70000').run()
    store.db.prepare('UPDATE meetings SET trashed_at = 1 WHERE id = ?').run(gone.id)
    const hits = store.transcriptLines('Reunião')
    expect(hits.map(h => [h.meetingId, h.startMs])).toEqual([[newer.id, 62_000], [older.id, 1500]])
    expect(hits[0]).toMatchObject({ title: 'Revisão da home', track: 'me', speaker: null })
    expect(hits[0].parts.some(p => p.hit && /reuniao/i.test(p.text))).toBe(true)
    expect(store.transcriptLines('versão do').map(h => h.startMs)).toEqual([62_000])
    expect(store.transcriptLines('reuniao', 10, folder.id).map(h => h.meetingId)).toEqual([newer.id])
    expect(store.transcriptLines('reuniao', 1)).toHaveLength(1)
    expect(store.transcriptLines('"; DROP TABLE segments; --')).toEqual([])
    expect(store.segments(newer.id).length).toBeGreaterThan(0)
  })

  it('opens the hit\'s note at its line and plays from its start', () => {
    setLanguage('pt-BR')
    expect(transcriptJump({ meetingId: 'm1', title: 'Revisão', startedAt: 5, startMs: 62_000.4 })).toEqual({
      source: { n: 0, meetingId: 'm1', title: 'Revisão', startedAt: 5, atMs: 62_000 }, play: true })
  })
})
