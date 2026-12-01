/**
 * The few settings the windows' preload needs from main's environment. A sandboxed preload has no process.env from
 * main, so main hands them over as one command-line argument (webPreferences.additionalArguments) and the preload
 * reads it back from process.argv.
 */
export const PRELOAD_ENV_KEYS = ['YOGURT_FAKE', 'YOGURT_FAKE_PLATFORM', 'YOGURT_PHONE'] as const
const FLAG = '--goma-preload-env='

export type PreloadEnv = Partial<Record<(typeof PRELOAD_ENV_KEYS)[number], string>>

/** the argument for additionalArguments: only the keys above, and only those set */
export function preloadEnvArg(env: Record<string, string | undefined>): string {
  const picked: PreloadEnv = {}
  for (const k of PRELOAD_ENV_KEYS) if (typeof env[k] === 'string') picked[k] = env[k]
  return FLAG + encodeURIComponent(JSON.stringify(picked))
}

/** what preloadEnvArg handed over; {} when it is missing or unreadable (only the known keys, only strings) */
export function preloadEnvFrom(argv: readonly string[]): PreloadEnv {
  const arg = argv.find((a) => a.startsWith(FLAG))
  if (!arg) return {}
  try {
    const raw = JSON.parse(decodeURIComponent(arg.slice(FLAG.length))) as Record<string, unknown>
    const env: PreloadEnv = {}
    for (const k of PRELOAD_ENV_KEYS) if (typeof raw?.[k] === 'string') env[k] = raw[k] as string
    return env
  } catch { return {} }
}
