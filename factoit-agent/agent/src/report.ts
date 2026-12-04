import type { Store, WeeklyRow } from './sheet.js'

/** ISO week label like 2026-W49. */
export function isoWeek(d: Date): string {
  const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()))
  const day = t.getUTCDay() || 7
  t.setUTCDate(t.getUTCDate() + 4 - day)
  const yearStart = new Date(Date.UTC(t.getUTCFullYear(), 0, 1))
  const week = Math.ceil(((t.getTime() - yearStart.getTime()) / 86_400_000 + 1) / 7)
  return `${t.getUTCFullYear()}-W${String(week).padStart(2, '0')}`
}

/** Rebuilds the Weekly sheet from the Log, so it is always consistent with what actually happened. */
export function buildWeekly(store: Store): WeeklyRow[] {
  const rows = new Map<string, WeeklyRow>()
  const row = (week: string) => {
    if (!rows.has(week)) rows.set(week, { week, found: 0, scored: 0, dropped: 0, built: 0, sent: 0, replies: 0, calls: 0, won: 0, opted_out: 0 })
    return rows.get(week)!
  }
  for (const e of store.log) {
    if (!e.timestamp) continue
    const r = row(isoWeek(new Date(e.timestamp)))
    switch (e.action) {
      case 'found': r.found++; break
      case 'scored': r.scored++; break
      case 'dropped': r.dropped++; break
      case 'built': r.built++; break
      case 'sent': r.sent++; break
      case 'replied': r.replies++; break
      case 'call': r.calls++; break
      case 'won': r.won++; break
      case 'opted_out': r.opted_out++; break
    }
  }
  store.weekly = [...rows.values()].sort((a, b) => a.week.localeCompare(b.week))
  return store.weekly
}

export function printReport(store: Store) {
  const weeks = buildWeekly(store)
  const byStatus = Object.fromEntries(
    [...new Set(store.leads.map((l) => l.status))].map((s) => [s, store.leads.filter((l) => l.status === s).length]),
  )
  console.log('\nLeads by status:')
  console.table(byStatus)
  console.log('Weekly activity:')
  console.table(weeks.slice(-6))
}
