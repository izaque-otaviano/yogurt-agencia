import { existsSync, readFileSync, writeFileSync, renameSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { AiError } from './openaiCompat'

export type CostCategory = 'transcription' | 'summary' | 'question'
type Period = { month: string; confirmed: Record<CostCategory, number>; pending: Record<string, { category: CostCategory; usd: number }> }
type Ledger = { limitUsd: number | null; periods: Period[] }
const empty = (month: string): Period => ({ month, confirmed: { transcription: 0, summary: 0, question: 0 }, pending: {} })
const monthOf = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`
const money = (n: unknown) => typeof n === 'number' && Number.isFinite(n) && n >= 0 ? n : 0

export function createXaiBudget(file: string, now: () => Date = () => new Date(), changed?: () => void) {
  let ledger: Ledger
  try { ledger = JSON.parse(existsSync(file) ? readFileSync(file, 'utf8') : '{}') as Ledger } catch { ledger = {} as Ledger }
  ledger = { limitUsd: ledger.limitUsd === null ? null : money(ledger.limitUsd ?? 2), periods: Array.isArray(ledger.periods) ? ledger.periods : [] }
  const active = new Set<string>()
  const save = () => { const tmp = `${file}.tmp`; writeFileSync(tmp, JSON.stringify(ledger), { mode: 0o600 }); renameSync(tmp, file); changed?.() }
  const current = () => {
    const month = monthOf(now())
    let p = ledger.periods.find(x => x.month === month)
    if (!p) { p = empty(month); ledger.periods.push(p); ledger.periods.sort((a, b) => b.month.localeCompare(a.month)); ledger.periods = ledger.periods.slice(0, 12); save() }
    return p
  }
  const view = () => {
    const p = current(), confirmed = Object.values(p.confirmed).reduce((a, b) => a + money(b), 0)
    const reserved = Object.values(p.pending).reduce((a, b) => a + money(b.usd), 0)
    return { month: p.month, limitUsd: ledger.limitUsd, confirmed, reserved, remaining: ledger.limitUsd === null ? null : Math.max(0, ledger.limitUsd - confirmed - reserved), categories: { ...p.confirmed }, history: ledger.periods.map(x => ({ month: x.month, categories: x.confirmed })) }
  }
  return {
    view,
    setLimit(value: number | null) { if (value !== null && (!Number.isFinite(value) || value < 0 || value > 100000)) throw new Error('invalid limit'); ledger.limitUsd = value; save(); return view() },
    clearLocalHistory() {
      const p = current()
      if (active.size) throw new Error('requests in progress')
      ledger.periods = [empty(p.month)]
      save(); return view()
    },
    reserve(category: CostCategory, usd: number) {
      if (!Number.isFinite(usd) || usd <= 0) throw new Error('invalid estimate')
      const p = current(), v = view()
      if (v.limitUsd !== null && v.confirmed + v.reserved + usd > v.limitUsd + 1e-10) throw new AiError('local-limit', null)
      const id = randomUUID(); p.pending[id] = { category, usd }; active.add(id); save(); return id
    },
    settle(id: string, actualUsd: number) {
      const p = ledger.periods.find(x => x.pending?.[id]); if (!p) return
      const pending = p.pending[id]; delete p.pending[id]; active.delete(id)
      p.confirmed[pending.category] = money(p.confirmed[pending.category]) + money(actualUsd)
      save()
    },
    release(id: string) { const p = ledger.periods.find(x => x.pending?.[id]); if (p) { delete p.pending[id]; active.delete(id); save() } },
  }
}
export type XaiBudget = ReturnType<typeof createXaiBudget>
