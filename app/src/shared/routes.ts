/** The renderer can navigate only within this workspace. */
export const isAppRoute = (route: unknown): route is string => typeof route === 'string' &&
  (['', '/meetings', '/chat', '/my-week', '/favorites', '/people', '/companies', '/recipes', '/trash', '/settings', '/settings/calendar', '/settings/recordings', '/settings/notes-model', '/settings/ai-models'].includes(route)
  (['', '/meetings', '/chat', '/my-week', '/favorites', '/people', '/companies', '/trash', '/connections', '/settings', '/settings/account', '/settings/calendar', '/settings/recordings', '/settings/notes-model', '/settings/ai-models'].includes(route)
    || /^\/(?:note|chat|folder)\/[\w-]+$/.test(route) || /^\/people\/[\w-]{4,600}$/.test(route)
    || /^\/companies\/[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+$/.test(route))
