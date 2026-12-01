import type { LibrarySource } from './types'
import type { Snapshot } from './snapshots'

export const taskStatuses = ['open', 'doing', 'waiting', 'done'] as const
export type TaskStatus = typeof taskStatuses[number]

export type ProjectTaskInput = {
  title: string
  owner: string
  due: string
  meetingId: string | null
  atMs: number | null
  snapshotId?: string | null
}

export type ProjectTask = ProjectTaskInput & {
  id: string
  status: TaskStatus
  source?: LibrarySource
  snapshot?: Snapshot
}
export type ProjectTaskInFolder = ProjectTask & { folderId: string; folderName: string }

export type MeetingBrief = {
  tasks: ProjectTask[]
  recent: Array<{ source: LibrarySource; approvals: string[]; /** Goma: what the summary lists as decided */ decisions?: string[] }>
}

/** Only bullet points already recorded under an approvals heading. */
export function recordedApprovals(markdown: string): string[] {
  return bulletsUnder(markdown, /^#{1,6}\s+\**(?:aprovações|aprovados|approvals)\**\s*[:#]*\s*$/i)
}
/** Goma: bullet points under a decisions heading (the summary's "## Decisões") */
export function recordedDecisions(markdown: string): string[] {
  return bulletsUnder(markdown, /^#{1,6}\s+\**(?:decisões|decisoes|decididos?|decisions)\**\s*[:#]*\s*$/i)
}
function bulletsUnder(markdown: string, heading: RegExp): string[] {
  const lines = markdown.split(/\r?\n/)
  const start = lines.findIndex(line => heading.test(line))
  if (start < 0) return []
  const end = lines.findIndex((line, i) => i > start && /^#{1,6}\s/.test(line))
  return lines.slice(start + 1, end < 0 ? undefined : end).flatMap(line => {
    const item = /^\s*[-*+]\s+(.+)$/.exec(line)?.[1]?.trim()
    return item ? [item.replace(/\*\*([^*]+)\*\*/g, '$1')] : []
  })
}
