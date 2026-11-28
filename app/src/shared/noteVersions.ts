/**
 * Earlier summaries of a meeting, kept when Yogurt (or an AI app) writes over one, so a rewrite never loses what was
 * there. Only the summary: the person's own notes are never versioned or replaced by a rewrite.
 */

/**
 * why the text was put aside: written again (Write again, a template, an AI app's rewrite or new people), replaced by
 * an AI app, the person's first edit of a freshly written summary, or before a restore
 */
export type NoteVersionReason = 'rewritten' | 'replaced' | 'edited' | 'restored'
/** edited: the text had the person's own changes in it */
export type NoteVersion = { id: number; meetingId: string; enhanced: string; createdAt: number; reason: NoteVersionReason; edited: boolean }
export type RestoreVersionResult = 'restored' | 'busy' | 'missing' | 'failed'

/** the most kept per meeting: older ones go first */
export const NOTE_VERSIONS_MAX = 20
