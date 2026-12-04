import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { LEADS_JSON_DIR, loadSettings } from '../src/config.js'
import { judgeSite } from '../src/audit.js'
import { previewUrl, projectName } from '../src/previews.js'
import { checkImprovements, checkMessages, PitchOutputSchema, WorkOutput } from '../src/work.js'
import { emptyLead } from '../src/types.js'

const sample = JSON.parse(fs.readFileSync(path.join(LEADS_JSON_DIR, 'sample-coaching.json'), 'utf8'))

function output(url: string, sender: string) {
  const text = (lang: string) => `Hello ${lang}\n${url}\nNot interested? Just reply STOP.\n${sender} | FactoIT`
  return {
    decision: 'pitch' as const,
    improvements: [] as string[],
    facts: { owner: '', email: '', branches: 0, courses: [], batches: [], fees: [] },
    preview: { nameHi: 'सैंपल', en: sample.en, hi: sample.hi },
    messages: { msg_en: text('en'), msg_hi: text('hi'), followup_en: text('fe'), followup_hi: text('fh') },
  }
}

describe('work output validation', () => {
  const lead = emptyLead({ id: 'L1', slug: 'sample-coaching', name: 'Sample' })
  const url = previewUrl(lead)
  const sender = loadSettings().sender.name

  it('accepts the sample preview shape and well-formed messages', () => {
    const r = PitchOutputSchema.safeParse(output(url, sender))
    expect(r.success).toBe(true)
    expect(checkMessages(lead, r.data!)).toEqual([])
  })

  it('rejects messages without the link or the STOP line', () => {
    const bad = output(url, sender)
    bad.messages.msg_en = `Hello, see https://wrong.example\n${sender}`
    const problems = checkMessages(lead, PitchOutputSchema.parse(bad))
    expect(problems.join(' ')).toMatch(/preview link/)
    expect(problems.join(' ')).toMatch(/STOP/)
  })

  it('rejects a preview missing required copy', () => {
    const bad = output(url, sender)
    bad.preview.en = { ...sample.en, hero: { kicker: '', title: '', titleAccent: '', lead: '' } }
    expect(WorkOutput.safeParse(bad).success).toBe(false)
  })

  it('accepts a skip decision with a reason and nothing else', () => {
    const r = WorkOutput.safeParse({ decision: 'skip', reason: 'Already has a modern website with booking and fees.' })
    expect(r.success).toBe(true)
  })

  it('requires 2+ improvements to pitch a lead that already has a website', () => {
    const withSite = emptyLead({ id: 'L2', slug: 'sample-coaching', website: 'https://example-coaching.in' })
    const out = PitchOutputSchema.parse(output(url, sender))
    expect(checkImprovements(withSite, out)).toHaveLength(1)
    expect(checkImprovements(withSite, { ...out, improvements: ['WhatsApp booking', 'mobile-friendly'] })).toEqual([])
    expect(checkImprovements(lead, out)).toEqual([]) // no website: no improvements needed
  })
})

describe('preview addresses', () => {
  it('uses a short project name so the Vercel git-preview address stays predictable', () => {
    const vidya = { name: 'Vidya Academy - Coaching institute', slug: 'vidya-academy-coaching-institute' }
    const manthan = { name: 'Manthan Academy indirapuram', slug: 'manthan-academy-indirapuram' }
    expect(projectName(vidya)).toBe('vidya-academy')
    expect(projectName(manthan)).toBe('manthan-academy')
    for (const l of [vidya, manthan]) expect(new URL(previewUrl(l)).hostname.split('.')[0].length).toBeLessThanOrEqual(63)
  })
})

describe('judgeSite', () => {
  const base = { url: 'https://x.in', https: true, mobileViewport: true, mobileOverflow: false, loadMs: 2000, whatsapp: true, booking: true, phoneLink: true, copyrightYear: 2026, hindi: false }
  const now = new Date('2026-12-04')

  it('calls a secure, mobile, WhatsApp + booking, current site good (nothing to sell)', () => {
    const v = judgeSite(base, now)
    expect(v.good).toBe(true)
    expect(v.minor).toContain('English only, no Hindi')
  })

  it('lists concrete gaps for a weak site', () => {
    const v = judgeSite({ ...base, https: false, mobileViewport: false, whatsapp: false, copyrightYear: 2019 }, now)
    expect(v.good).toBe(false)
    expect(v.gaps).toHaveLength(4)
  })
})
