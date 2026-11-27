import { isFolderAppearance } from '../shared/folderAppearance'
import { ipcMain } from 'electron'
import { isId, text } from './ipcArgs'
import type { Store } from './store'
import { taskStatuses, type TaskStatus } from '../shared/projectTasks'
import { isProjectDate } from '../shared/taskSuggestions'
import { approvalText } from '../shared/projectApprovals'

/**
 * Folders: named folders of meetings, from the sidebar, a note's menu and its header chip. Every change tells the
 * windows (changed), so the sidebar, a folder's page and an open note all follow.
 */
export function hookFolders(d: { store: Store; changed: () => void }) {
  const { store } = d
  const folder = (id: unknown): id is string => isId(id) && !!store.folder(id)
  const meeting = (id: unknown): id is string => isId(id) && !!store.meeting(id)
  ipcMain.handle('folders:suggestion', (_e, id: unknown) => {
    if (!meeting(id) || store.meeting(id)?.trashedAt != null || store.foldersOf(id).length) return null
    const s = store.folderSuggestion(id)
    return s.state === 'pending' && s.folderId ? store.folder(s.folderId) ?? null : null
  })
  ipcMain.handle('folders:dismiss-suggestion', (_e, id: unknown) => {
    if (meeting(id)) { store.dismissFolderSuggestion(id); d.changed() }
  })
  ipcMain.handle('folders:list', () => store.folders())
  ipcMain.handle('folders:all-project-tasks', () => store.projectTasks())
  ipcMain.handle('folders:project-update', (_e, id: unknown) => isId(id) ? store.projectUpdate(id) ?? null : null)
  ipcMain.handle('folders:project-approvals', (_e, id: unknown) => {
    if (!folder(id)) throw new Error('Folder unavailable')
    return store.projectApprovals(id)
  })
  ipcMain.handle('folders:record-approval', (_e, id: unknown, folderId: unknown, meetingId: unknown, raw: unknown) => {
    if (!isId(id) || !isId(folderId) || !isId(meetingId)) return false
    const fields = approvalText(raw)
    if (!fields) return false
    const { atMs, snapshotId, supersedesId } = raw as Record<string, unknown>
    if (atMs !== null && (typeof atMs !== 'number' || !Number.isSafeInteger(atMs) || atMs < 0)) return false
    if ((snapshotId !== null && !isId(snapshotId)) || (supersedesId !== null && !isId(supersedesId))) return false
    const saved = store.recordProjectApproval(id, folderId, meetingId, { ...fields, atMs, snapshotId, supersedesId })
    if (saved) d.changed()
    return saved
  })
  ipcMain.handle('folders:project-tasks', (_e, id: unknown) => {
    if (!folder(id)) throw new Error('Folder unavailable')
    return store.projectTasks(id)
  })
  ipcMain.handle('folders:meeting-brief', (_e, id: unknown, before: unknown) => {
    if (!folder(id) || typeof before !== 'number' || !Number.isSafeInteger(before)) throw new Error('Invalid brief')
    return store.meetingBrief(id, before)
  })
  ipcMain.handle('folders:save-project-task', (_e, folderId: unknown, raw: unknown, id: unknown) => {
    if (!folder(folderId) || (id !== undefined && !isId(id)) || !raw || typeof raw !== 'object') return false
    const input = raw as Record<string, unknown>
    const title = text(input.title, 240)?.trim(), owner = text(input.owner, 100)?.trim()
    const { due, meetingId, atMs, snapshotId } = input
    if (!title || owner === undefined || typeof due !== 'string' || (due && !isProjectDate(due))) return false
    if (meetingId !== null && !isId(meetingId)) return false
    if (atMs !== null && (!meetingId || typeof atMs !== 'number' || !Number.isSafeInteger(atMs) || atMs < 0)) return false
    if (snapshotId != null && (!meetingId || !isId(snapshotId))) return false
    const saved = store.saveProjectTask(folderId, { title, owner, due, meetingId, atMs, snapshotId }, id)
    if (saved) d.changed()
    return saved
  })
  ipcMain.handle('folders:project-task-status', (_e, folderId: unknown, id: unknown, status: unknown) => {
    if (!folder(folderId) || !isId(id) || !taskStatuses.includes(status as TaskStatus)) return false
    const saved = store.setProjectTaskStatus(folderId, id, status as TaskStatus)
    if (saved) d.changed()
    return saved
  })
  ipcMain.handle('folders:reorder', (_e, ids: unknown) => {
    if (!Array.isArray(ids) || !ids.every(isId) || !store.reorderFolders(ids)) return false
    d.changed(); return true
  })
  ipcMain.handle('folders:of', (_e, id: unknown) => (isId(id) ? store.foldersOf(id) : []))
  ipcMain.handle('folders:create', (_e, name: unknown, appearance?: unknown) => {
    const n = text(name, 200)
    if (!n?.trim() || (appearance !== undefined && !isFolderAppearance(appearance))) return undefined
    const s = store.createFolder(n, appearance)
    d.changed()
    return s
  })
  ipcMain.handle('folders:appearance', (_e, id: unknown, appearance: unknown) => {
    if (!folder(id) || !isFolderAppearance(appearance)) return false
    store.setFolderAppearance(id, appearance); d.changed(); return true
  })
  ipcMain.handle('folders:rename', (_e, id: unknown, name: unknown) => {
    const n = text(name, 200)
    if (!folder(id) || !n?.trim()) return
    store.renameFolder(id, n); d.changed()
  })
  // its meetings stay
  ipcMain.handle('folders:delete', (_e, id: unknown) => { if (folder(id)) { store.deleteFolder(id); d.changed() } })
  ipcMain.handle('folders:meeting-choices', (_e, id: unknown) => {
    if (!folder(id)) throw new Error('Folder unavailable')
    return store.folderMeetingChoices(id)
  })
  ipcMain.handle('folders:add-many', (_e, id: unknown, ids: unknown) => {
    if (!folder(id) || !Array.isArray(ids) || !ids.every(isId) || !store.addMeetingsToFolder(id, ids)) return false
    d.changed()
    return true
  })
  ipcMain.handle('folders:add', (_e, id: unknown, meetingId: unknown) => { if (folder(id) && meeting(meetingId)) { store.addToFolder(id, meetingId); d.changed() } })
  ipcMain.handle('folders:remove', (_e, id: unknown, meetingId: unknown) => { if (isId(id) && isId(meetingId)) { store.removeFromFolder(id, meetingId); d.changed() } })
}
