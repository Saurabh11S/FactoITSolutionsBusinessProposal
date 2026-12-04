import { loadSettings } from './config.js'
import type { Store } from './sheet.js'
import type { Lead } from './types.js'

const DAY = 86_400_000

export function daysSince(iso: string, now = new Date()) {
  return Math.floor((now.getTime() - new Date(iso).getTime()) / DAY)
}

/**
 * Day 2 → follow-up 1, day 5 → follow-up 2 (both go back to the approval queue), day 9 → close.
 * Leads that replied, opted out, or were skipped are never touched (their status is not 'sent').
 */
export function processFollowups(store: Store, now = new Date()) {
  const { days, maxSent } = loadSettings().followups
  const changed: Lead[] = []
  for (const lead of store.withStatus('sent')) {
    if (!lead.sent_at || lead.opted_out === 'yes') continue
    const age = daysSince(lead.sent_at, now)
    const n = lead.followup_n || 0
    if (n < maxSent && n < days.length && age >= days[n]) {
      store.update(
        lead.id,
        { status: 'queued', followup_n: n + 1, next_followup: nextDate(lead.sent_at, days[n + 1]) },
        'followup_due',
        `follow-up ${n + 1} on day ${age}`,
      )
      changed.push(lead)
    } else if (n >= maxSent && age >= days[days.length - 1]) {
      store.update(lead.id, { status: 'closed', next_followup: '' }, 'closed', `no reply after ${age} days`)
      changed.push(lead)
    }
  }
  return changed
}

export function nextDate(fromIso: string, day: number | undefined) {
  if (day === undefined) return ''
  return new Date(new Date(fromIso).getTime() + day * DAY).toISOString().slice(0, 10)
}
