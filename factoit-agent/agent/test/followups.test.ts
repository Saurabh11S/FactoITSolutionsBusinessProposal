import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { formatHours } from '../src/find.js'
import { processFollowups } from '../src/followups.js'
import { parseIndianPhone, waCheckLink } from '../src/phone.js'
import { Store } from '../src/sheet.js'
import { emptyLead } from '../src/types.js'

const DAY = 86_400_000

describe('processFollowups', () => {
  it('re-queues on day 2 and 5, then closes on day 9', async () => {
    const store = new Store(path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'factoit-')), 'leads.xlsx'))
    const sentAt = new Date('2026-12-01T10:00:00Z')
    store.add(emptyLead({ id: 'L0001', name: 'A', status: 'sent', sent_at: sentAt.toISOString() }))
    const at = (d: number) => new Date(sentAt.getTime() + d * DAY + 3600_000)

    expect(processFollowups(store, at(1))).toHaveLength(0)
    processFollowups(store, at(2))
    expect(store.byId('L0001')).toMatchObject({ status: 'queued', followup_n: 1 })

    store.setStatus('L0001', 'sent') // you sent follow-up 1
    expect(processFollowups(store, at(4))).toHaveLength(0)
    processFollowups(store, at(5))
    expect(store.byId('L0001')).toMatchObject({ status: 'queued', followup_n: 2 })

    store.setStatus('L0001', 'sent') // you sent follow-up 2
    expect(processFollowups(store, at(8))).toHaveLength(0)
    processFollowups(store, at(9))
    expect(store.byId('L0001')!.status).toBe('closed')
  })

  it('never touches leads that replied or opted out', () => {
    const store = new Store('unused.xlsx')
    store.add(emptyLead({ id: 'L1', status: 'replied', sent_at: '2026-01-01T00:00:00Z' }))
    store.add(emptyLead({ id: 'L2', status: 'opted_out', sent_at: '2026-01-01T00:00:00Z' }))
    expect(processFollowups(store, new Date('2026-12-01'))).toHaveLength(0)
  })
})

describe('helpers', () => {
  it('formats Google opening hours', () => {
    expect(
      formatHours([
        'Friday11:30 AM–8 PM',
        'Saturday11:30 AM–8 PM',
        "Sunday(Dr. B R. Ambedkar's Nirwan Diwas)Closed Hours might differ",
        'Monday11:30 AM–8 PM',
        'Tuesday11:30 AM–8 PM',
        'Wednesday11:30 AM–8 PM',
        'Thursday11:30 AM–8 PM',
        '5',
      ]),
    ).toBe('Mon–Sat 11:30 AM–8 PM, Sun Closed')
  })

  it('recognises Indian mobiles and landlines', () => {
    expect(waCheckLink('098210 62120')).toBe('https://wa.me/919821062120')
    expect(waCheckLink('0120 412 3456')).toBe('')
    expect(parseIndianPhone('+91 95556 19249')?.mobile).toBe(true)
  })
})
