import { describe, expect, it } from 'vitest'
import { buildDraftUrl, draftRecipients, isAllowedDraftUrl, splitEmailDraft } from '../src/shared/draftSend'

describe('draft links: only what Goma builds is opened', () => {
  it('opens the links it builds, with every kind of text in them', () => {
    const body = 'Olá!\r\nLinha 2 & mais?cc=x@y.com #tag "aspas" <b> 100% ✔\u0000'
    for (const kind of ['gmail', 'mailto', 'whatsapp'] as const) {
      const { url } = buildDraftUrl(kind, { to: ['ana+teste@cliente.com.br', 'beto@x.io'], subject: 'Reunião: próximos passos', body })
      expect(isAllowedDraftUrl(url), url).toBe(true)
    }
    expect(isAllowedDraftUrl(buildDraftUrl('mailto', { body: 'sem ninguém' }).url)).toBe(true)
  })

  it('a subject never carries a line break or a control character, so it cannot add a header', () => {
    const { subject } = splitEmailDraft('Assunto: Oi\u0085Bcc: x@y.com Cc: z@y.com\u0000\u000b!\nCorpo', 'Reunião')
    expect(subject).toBe('Oi Bcc: x@y.com Cc: z@y.com !')
    const { url } = buildDraftUrl('mailto', { to: ['a@b.com'], subject: 'Oi\r\nBcc: x@y.com', body: 'corpo\r\nBcc: x@y.com' })
    const [, query] = url.split('?')
    expect(query.split('&').map(p => p.split('=')[0])).toEqual(['subject', 'body'])
    expect(decodeURIComponent(query.split('&')[0])).toBe('subject=Oi Bcc: x@y.com')
  })

  it('addresses that could add a field or another recipient are left out', () => {
    expect(draftRecipients([{ email: 'a@b.com?bcc=x@y.com' }, { email: 'a@b.com,x@y.com' }, { email: 'a@b.com&cc=x@y.com' }, { email: 'a@b.com\r\nBcc: x@y.com' },
      { email: 'a%0Abcc@b.com' }, { email: '"a b"@b.com' }, { email: 'ok@b.com' }], [])).toEqual(['ok@b.com'])
  })

  it('refuses a link with fields a draft never has (cc, bcc, attach), other hosts and other pages', () => {
    for (const url of [
      'mailto:a@b.com?subject=x&body=y&bcc=espia@x.com', 'mailto:a@b.com?cc=espia@x.com', 'mailto:a@b.com?attach=/etc/passwd&body=y',
      'mailto:a@b.com?subject=x&subject=y', 'mailto:a@b.com,espia@x.com%0Abcc:z@x.com?subject=x', 'mailto:a@b.com?subject=x?body=y', 'mailto:a@b.com',
      'mailto:a@b.com?subject=x\nBcc: y@x.com', `mailto:a@b.com?body=${'a'.repeat(9000)}`,
      'https://mail.google.com/mail/?view=cm&fs=1&to=a@b.com&bcc=espia@x.com', 'https://mail.google.com/mail/?view=cm&view=x', 'https://mail.google.com/mail/?view=cm&to=a@b.com,nada',
      'https://mail.google.com/mail/?view=cm#x', 'https://wa.me/?text=oi&phone=1', 'https://wa.me/5511999999999?text=oi', 'https://wa.me/', 'file:///etc/passwd',
    ]) expect(isAllowedDraftUrl(url), url).toBe(false)
  })
})
