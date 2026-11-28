import { afterEach, expect, it } from 'vitest'
import { settingsLabels, settingsSections } from '../src/renderer/src/settingsLabels'
import { setLanguage } from '../src/shared/i18n'

afterEach(() => setLanguage('en'))

it.each(['en', 'pt-BR'])('names every Settings section and says honestly what Connections cannot do yet (%s)', language => {
  setLanguage(language)
  const l = settingsLabels()
  for (const id of settingsSections) expect(l.sections[id]).toBeTruthy()
  expect(Object.keys(l.sections)).toEqual([...settingsSections])
  for (const word of ['Gmail', 'Notion', 'Slack']) expect(l.notAvailable).toContain(word)
})

it('keeps the Settings sections in the Granola order, in Portuguese', () => {
  setLanguage('pt-BR')
  expect(settingsSections.map(id => settingsLabels().sections[id])).toEqual(
    ['Geral', 'Conta', 'Calendários', 'Gravação', 'Modelos de IA', 'Meu contexto', 'Notificações', 'Dados e privacidade', 'Atualizações', 'Sobre'])
  expect(settingsLabels().promptTitle).toBe('Gravar a reunião?')
})
