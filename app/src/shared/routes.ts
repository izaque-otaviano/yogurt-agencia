/** The renderer can navigate only within this workspace. */
export const isAppRoute = (route: unknown): route is string => typeof route === 'string' &&
  (['', '/meetings', '/chat', '/my-week', '/trash', '/settings', '/settings/calendar', '/settings/recordings', '/settings/notes-model', '/settings/ai-models'].includes(route) || /^\/(?:note|chat|folder)\/[\w-]+$/.test(route))
