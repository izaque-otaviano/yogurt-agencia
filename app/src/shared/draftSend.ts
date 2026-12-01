// Goma: a recipe's text opened, never sent, in the person's own e-mail or WhatsApp. The renderer only says which
// kind and which meeting; main builds the link here, from fixed origins, and checks it again before opening it.
import type { Person } from './types'

export const DRAFT_SEND_KINDS = ['gmail', 'mailto', 'whatsapp'] as const
export type DraftSendKind = typeof DRAFT_SEND_KINDS[number]
export const isDraftSendKind = (value: unknown): value is DraftSendKind => (DRAFT_SEND_KINDS as readonly unknown[]).includes(value)
export type DraftSendRequest = { kind: DraftSendKind; meetingId: string; text: string }
export type DraftSendResult = { ok: true; truncated: boolean } | { ok: false }

/** the most text a request may carry; a longer draft is cut before any link is built */
export const MAX_DRAFT_TEXT = 20_000
/** whole-link limits that the receiving app reliably opens (mail clients are the strictest) */
export const DRAFT_URL_LIMITS: Record<DraftSendKind, number> = { gmail: 7_500, mailto: 1_900, whatsapp: 4_000 }
const MAX_RECIPIENTS = 30

/** Which ways to open a recipe's result: the follow-up e-mail and the WhatsApp message only. */
export function draftSendKinds(workflowId: string): DraftSendKind[] {
  if (workflowId === 'followup-email') return ['gmail', 'mailto']
  if (workflowId === 'whatsapp') return ['whatsapp']
  return []
}

/** a plain address: nothing that could close the field or add another one to the link */
const EMAIL = /^[a-z0-9._+-]+@[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+$/i

/** The other people at the meeting with a usable address; the person's own addresses left out, each once. */
export function draftRecipients(attendees: Pick<Person, 'email'>[], own: Array<string | null | undefined>): string[] {
  const mine = new Set(own.map(e => e?.trim().toLowerCase()).filter(Boolean))
  const out: string[] = []
  for (const p of attendees) {
    const email = p.email?.trim().toLowerCase()
    if (!email || email.length > 254 || !EMAIL.test(email) || mine.has(email) || out.includes(email)) continue
    out.push(email)
    if (out.length >= MAX_RECIPIENTS) break
  }
  return out
}

/** "Assunto: …" (or Subject:) on one of the first lines becomes the subject; the rest is the body. */
export function splitEmailDraft(text: string, fallbackSubject: string): { subject: string; body: string } {
  const lines = text.replace(/\r\n?/g, '\n').split('\n')
  const at = lines.slice(0, 4).findIndex(line => /^\s*(?:\*\*|#+\s*)?\s*(?:assunto|subject)\s*:/i.test(line))
  if (at < 0) return { subject: oneLine(fallbackSubject), body: text.trim() }
  const subject = oneLine(lines[at].replace(/^\s*(?:\*\*|#+\s*)?\s*(?:assunto|subject)\s*:\s*(?:\*\*)?/i, '').replace(/\*\*/g, ''))
  const body = [...lines.slice(0, at), ...lines.slice(at + 1)].join('\n').trim()
  return { subject: subject || oneLine(fallbackSubject), body }
}
// a subject is one line of visible text: line breaks and control characters (a header's separators) become spaces
const oneLine = (text: string) => text.replace(/[\s\u0000-\u001f\u007f-\u009f\u2028\u2029]+/g, ' ').trim().slice(0, 200)

/** Markdown bold read as each app writes it: *bold* in WhatsApp, plain words in an e-mail; headings lose their marks */
export function draftText(kind: DraftSendKind, text: string): string {
  return text.replace(/\r\n?/g, '\n').replace(/^#{1,6}\s+/gm, '')
    .replace(/\*\*([^*\n]+)\*\*/g, kind === 'whatsapp' ? '*$1*' : '$1').trim()
}

/** RFC 6068 wants CRLF line breaks in a mailto body; Gmail and WhatsApp read plain LF */
const encode = (text: string, crlf = false) => encodeURIComponent(crlf ? text.replace(/\r?\n/g, '\r\n') : text)
const encodeAddress = (email: string) => encodeURIComponent(email).replace(/%40/g, '@')

function link(kind: DraftSendKind, to: string[], subject: string, body: string): string {
  if (kind === 'whatsapp') return `https://wa.me/?text=${encode(body)}`
  if (kind === 'gmail') return `https://mail.google.com/mail/?view=cm&fs=1&to=${to.map(encodeAddress).join(',')}&su=${encode(subject)}&body=${encode(body)}`
  return `mailto:${to.map(encodeAddress).join(',')}?subject=${encode(subject, true)}&body=${encode(body, true)}`
}

/** a prefix of `text` that never splits a surrogate pair */
const prefix = (text: string, n: number) => Array.from(text).slice(0, n).join('')

/**
 * The link for one kind, its body cut (on a whole character, with an ellipsis) until the whole link fits the
 * kind's limit. `truncated` tells the person the full text did not fit.
 */
export function buildDraftUrl(kind: DraftSendKind, d: { to?: string[]; subject?: string; body: string }, limit = DRAFT_URL_LIMITS[kind]): { url: string; truncated: boolean } {
  const to = kind === 'whatsapp' ? [] : (d.to ?? []).filter(e => EMAIL.test(e))
  const subject = kind === 'whatsapp' ? '' : oneLine(d.subject ?? '')
  const body = d.body.slice(0, MAX_DRAFT_TEXT)
  const whole = link(kind, to, subject, body)
  if (whole.length <= limit && body.length === d.body.length) return { url: whole, truncated: false }
  const chars = Array.from(body)
  let lo = 0, hi = chars.length
  // the longest prefix that fits, found by halving (encoded lengths only grow with more text)
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2)
    if (link(kind, to, subject, `${prefix(body, mid).trimEnd()}…`).length <= limit) lo = mid
    else hi = mid - 1
  }
  return { url: link(kind, to, subject, `${prefix(body, lo).trimEnd()}…`), truncated: true }
}

/** the fields a draft link carries; a link with any other (cc, bcc, attach…) is not one of ours */
const MAILTO_FIELDS = new Set(['subject', 'body'])
const GMAIL_FIELDS = new Set(['view', 'fs', 'to', 'su', 'body'])
const decoded = (text: string): string | null => { try { return decodeURIComponent(text) } catch { return null } }

/**
 * The only links a draft may open: Gmail's compose page, wa.me's share page and a mailto: address, each with only
 * the fields buildDraftUrl writes (recipients that are plain addresses, a subject and a body; never cc, bcc or attach).
 */
export function isAllowedDraftUrl(url: string): boolean {
  if (url.length > Math.max(...Object.values(DRAFT_URL_LIMITS)) || /[\s<>"\u0000-\u001f\u007f]/.test(url)) return false
  if (url.startsWith('mailto:')) {
    const [to, query, ...more] = url.slice('mailto:'.length).split('?')
    if (more.length || query === undefined) return false
    if (to && !to.split(',').every(address => { const plain = decoded(address); return plain !== null && EMAIL.test(plain) })) return false
    const fields = query.split('&').map(pair => pair.split('=')[0].toLowerCase())
    return fields.every(f => MAILTO_FIELDS.has(f)) && new Set(fields).size === fields.length
  }
  let parsed: URL
  try { parsed = new URL(url) } catch { return false }
  if (parsed.protocol !== 'https:' || parsed.username || parsed.password || parsed.port || parsed.hash) return false
  const fields = [...parsed.searchParams.keys()]
  if (new Set(fields).size !== fields.length) return false
  if (parsed.origin === 'https://mail.google.com') {
    return parsed.pathname === '/mail/' && parsed.searchParams.get('view') === 'cm' && fields.every(f => GMAIL_FIELDS.has(f))
      && (parsed.searchParams.get('to') ?? '').split(',').filter(Boolean).every(address => EMAIL.test(address))
  }
  if (parsed.origin === 'https://wa.me') return parsed.pathname === '/' && fields.length === 1 && fields[0] === 'text'
  return false
}
