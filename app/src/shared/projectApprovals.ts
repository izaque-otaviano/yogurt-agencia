import type { Snapshot } from './snapshots'
import type { LibrarySource } from './types'

export const APPROVAL_LIMITS = { title: 160, version: 100, approvedBy: 160 } as const

export type ApprovalInput = {
  title: string
  version: string
  approvedBy: string
  atMs: number | null
  snapshotId: string | null
  supersedesId: string | null
}

export type ProjectApproval = ApprovalInput & {
  id: string
  meetingTitle: string
  meetingAt: number
  recordedAt: number
  replaced: boolean
  previousVersion?: string
  source?: LibrarySource
  snapshot?: Snapshot
}

export function approvalText(input: unknown): Pick<ApprovalInput, 'title' | 'version' | 'approvedBy'> | undefined {
  if (!input || typeof input !== 'object') return
  const value = input as Partial<ApprovalInput>
  if (typeof value.title !== 'string' || typeof value.version !== 'string' || typeof value.approvedBy !== 'string') return
  const fields = { title: value.title.trim(), version: value.version.trim(), approvedBy: value.approvedBy.trim() }
  if (!fields.title || fields.title.length > APPROVAL_LIMITS.title ||
    !fields.version || fields.version.length > APPROVAL_LIMITS.version ||
    !fields.approvedBy || fields.approvedBy.length > APPROVAL_LIMITS.approvedBy) return
  return fields
}
