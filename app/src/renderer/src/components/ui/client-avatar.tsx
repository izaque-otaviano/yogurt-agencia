import type { FolderAppearance } from '../../../../shared/folderAppearance'

/** The kit's tonal pairs for clients without a chosen colour; the same name always gets the same pair */
const tones = ['rose', 'blue', 'green', 'amber', 'teal', 'violet', 'orange'] as const

function toneFor(name: string): string {
  let h = 0
  for (const ch of name) h = (h * 31 + ch.codePointAt(0)!) >>> 0
  return tones[h % tones.length]
}

/** "Padaria Trigo Bom" → "P", "Dra. Paula" → "P" */
export function clientInitial(name: string): string {
  const word = name.trim().split(/\s+/).find(w => !w.endsWith('.')) ?? name.trim()
  return (word[0] ?? '?').toLocaleUpperCase()
}

/** A client's round avatar: its initial in the interface face, tinted with the folder colour */
export function ClientAvatar({ name, appearance, size = 22 }: { name: string; appearance: Pick<FolderAppearance, 'color'>; size?: number }) {
  const color = appearance.color && appearance.color !== 'default' ? appearance.color : toneFor(name)
  return <span className="client-avatar" data-folder-color={color} aria-hidden="true"
    style={{ width: size, height: size, fontSize: Math.round(size * 0.5) }}>{clientInitial(name)}</span>
}
