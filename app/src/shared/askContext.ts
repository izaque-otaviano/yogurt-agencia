/** person: a People key (shared/directory.ts); company: an email domain. Both read only the meetings with them. */
export type ContextChip = { kind: 'meeting' | 'folder' | 'person' | 'company'; id: string }
export type ContextTarget = ContextChip & { title: string; startedAt?: number }
/** Sent scope is retained; only new draft attachments are appended, in selection order. */
export function attachContext<T extends ContextChip>(scope: T[], draft: T[]): T[] {
  const seen = new Set<string>()
  return [...scope, ...draft].filter(c => {
    const key = `${c.kind}:${c.id}`
    if (seen.has(key)) return false
    seen.add(key); return true
  })
}
export function contextKey(chips: ContextChip[]): string { return JSON.stringify(chips.map(c => `${c.kind}:${c.id}`).sort()) }
export function chipScope(chips: ContextChip[], meeting: (id: string) => boolean, folder: (id: string) => string[], group: (chip: ContextChip) => string[] = () => []): string[] | undefined {
  if (!chips.length) return undefined
  return [...new Set(chips.flatMap(c => c.kind === 'meeting' ? meeting(c.id) ? [c.id] : [] : (c.kind === 'folder' ? folder(c.id) : group(c)).filter(meeting)))]
}
type AskDestination = { kind: 'focus' } | { kind: 'panel' } | { kind: 'conversation'; chips: ContextChip[] }
export function askDestination(route: string): AskDestination {
  if (route === '/chat' || route.startsWith('/chat/')) return { kind: 'focus' }
  if (route.startsWith('/note/')) return { kind: 'panel' }
  if (route.startsWith('/folder/')) return { kind: 'conversation', chips: [{ kind: 'folder', id: route.slice(8) }] }
  if (route.startsWith('/people/')) return { kind: 'conversation', chips: [{ kind: 'person', id: route.slice(8) }] }
  if (route.startsWith('/companies/')) return { kind: 'conversation', chips: [{ kind: 'company', id: route.slice(11) }] }
  return { kind: 'conversation', chips: [] }
}

export function mentionAt(value: string, caret: number): { start: number; end: number; query: string } | undefined {
  const match = /(?:^|\s)@([^@\n]{0,80})$/.exec(value.slice(0, caret))
  return match ? { start: caret - match[1].length - 1, end: caret, query: match[1] } : undefined
}
