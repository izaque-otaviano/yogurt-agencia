import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, expect, it, vi } from 'vitest'
import { AboutGoma } from '../src/renderer/src/components/AboutGoma'
import { setLanguage } from '../src/shared/i18n'

afterEach(() => { vi.unstubAllGlobals(); setLanguage('en') })

it.each(['en', 'pt-BR'])('names Goma, credits Yogurt under MIT and links nowhere (%s)', language => {
  setLanguage(language)
  vi.stubGlobal('window', { yogurt: { os: 'linux' } })
  const html = renderToStaticMarkup(createElement(AboutGoma))
  expect(html).toContain('Goma')
  expect(html).toContain('Yogurt')
  expect(html).toContain('MIT')
  expect(html).not.toMatch(/href=|github|discord/i)
  expect(html).not.toContain('aria-haspopup')
})
