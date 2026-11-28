import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it } from 'vitest'
import { MARK, MARK_FIT, WORD, WORDMARK_VIEWBOX, WORDMARK_WORD_AT } from '../src/shared/logo'
import { Logo, Wordmark } from '../src/renderer/src/components/Logo'

const svg = (name: string) => readFileSync(join(import.meta.dirname, '../build', name), 'utf8')
const paths = (text: string) => [...text.matchAll(/ d="([^"]+)"/g)].map(m => m[1])

it('uses the Goma mark and lettering in the renderer and packaging', () => {
  const hash = (path: string) => createHash('sha256').update(path).digest('hex')
  expect(hash(MARK)).toBe('23a9a8bbb1d103e5a2065999de545e23ea5076891bee5069923cb1dd0d6ef1e7')
  expect(hash(WORD)).toBe('a25807243b9c73afc2fffdb109ceae7275acacc1347d936e5d20f02992aaaccc')
  expect(paths(svg('logo.svg'))).toEqual([MARK])
  expect(paths(svg('logo-mono.svg'))).toEqual([MARK])
  expect(paths(svg('wordmark.svg'))).toEqual([MARK, WORD])
  expect(paths(svg('icon.svg'))).toEqual([MARK])
  const lockup = renderToStaticMarkup(createElement(Wordmark, { height: 22 }))
  expect(paths(lockup)).toEqual([MARK, WORD])
  expect(lockup).toContain(`viewBox="${WORDMARK_VIEWBOX}"`)
  expect(lockup).toContain(WORDMARK_WORD_AT)
  expect(svg('wordmark.svg')).toContain(`viewBox="${WORDMARK_VIEWBOX}"`)
  expect(svg('wordmark.svg')).toContain(WORDMARK_WORD_AT)
})

it('keeps the small mark in its square and fills 52% of the Mac tile', () => {
  const corner = renderToStaticMarkup(createElement(Logo, { size: 18, className: 'corner-brand' }))
  expect(paths(corner)).toEqual([MARK])
  expect(corner).toContain('width="18" height="18"')
  expect(corner).toContain('fill="currentColor"')
  expect(corner).toContain(MARK_FIT)
  const icon = svg('icon.svg')
  const [, x, y, scale] = icon.match(/fill="#FFFFFF" transform="translate\(([^ ]+) ([^)]+)\) scale\(([^)]+)\)"/)!.map(Number)
  expect(80 * scale / 1024).toBeCloseTo(.52, 2)
  expect(x + 50 * scale).toBeCloseTo(512, 0)
  expect(y + 50 * scale).toBeCloseTo(512, 0)
})
