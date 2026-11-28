import { describe, expect, it } from 'vitest'
import { fill, shellTables } from '../src/renderer/src/shellLabels'

describe('shell labels', () => {
  it('fills placeholders', () => {
    expect(fill('Começa em {n} min', { n: 5 })).toBe('Começa em 5 min')
  })
  it('has the same keys in English and Brazilian Portuguese', () => {
    expect(Object.keys(shellTables['pt-BR']).sort()).toEqual(Object.keys(shellTables.en).sort())
  })
})
