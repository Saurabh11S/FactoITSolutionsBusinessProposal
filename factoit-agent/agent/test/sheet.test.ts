import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { Store, mapsKey, slugify } from '../src/sheet.js'
import { emptyLead } from '../src/types.js'

describe('Store (Excel round trip)', () => {
  it('writes and reads leads and the log', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'factoit-'))
    const file = path.join(dir, 'leads.xlsx')
    const s = await Store.open(file)
    const id = s.nextId()
    s.add(
      emptyLead({
        id,
        slug: s.uniqueSlug(slugify('Vidya Academy')),
        name: 'Vidya Academy',
        rating: 4.5,
        reviews: 94,
        phone: '099117 30731',
        maps_url: 'https://www.google.com/maps/place/Vidya+Academy/data=!4m7!3m6!1s0x390cf1:0xabc!8m2',
        msg_hi: 'नमस्ते जी 🙏',
      }),
    )
    s.setStatus(id, 'scored', '+7')
    expect(await s.save()).toBe(true)

    const again = await Store.open(file)
    const lead = again.byId(id)!
    expect(lead.name).toBe('Vidya Academy')
    expect(lead.rating).toBe(4.5)
    expect(lead.reviews).toBe(94)
    expect(lead.status).toBe('scored')
    expect(lead.msg_hi).toBe('नमस्ते जी 🙏')
    expect(again.log.map((l) => l.action)).toEqual(['found', 'scored'])
    expect(again.hasMapsUrl('https://www.google.com/maps/place/Vidya+Academy/data=!4m7!3m6!1s0x390cf1:0xabc!8m2?hl=en')).toBe(true)
    expect(again.nextId()).toBe('L0002')
  })

  it('moves dropped leads to the Dropped sheet but still never re-adds them', async () => {
    const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'factoit-')), 'leads.xlsx')
    const s = await Store.open(file)
    const url = 'https://www.google.com/maps/place/X/data=!1s0xaa:0xbb!8m2'
    s.add(emptyLead({ id: 'L0001', name: 'Big Franchise', maps_url: url, score_reasons: '-10 franchise' }))
    s.setStatus('L0001', 'dropped')
    await s.save()
    const again = await Store.open(file)
    expect(again.leads).toHaveLength(0)
    expect(again.dropped[0]).toMatchObject({ id: 'L0001', name: 'Big Franchise', reason: '-10 franchise' })
    expect(again.hasMapsUrl(url)).toBe(true)
    expect(again.nextId()).toBe('L0002')
  })

  it('derives stable keys and slugs', () => {
    expect(mapsKey('https://www.google.com/maps/place/X/data=!1s0x1:0x2!8m2')).toBe('0x1:0x2')
    expect(slugify('FLIPPED ACADEMY (Class 1–12)')).toBe('flipped-academy-class-1-12')
  })
})
