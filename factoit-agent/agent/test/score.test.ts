import { describe, expect, it } from 'vitest'
import { loadScoring } from '../src/config.js'
import { franchiseBrand, scoreLead, websiteKind } from '../src/score.js'
import { emptyLead } from '../src/types.js'

const cfg = loadScoring()

describe('scoreLead', () => {
  it('passes a highly rated centre with no website (FLIPPED ACADEMY shape)', () => {
    const r = scoreLead(emptyLead({ name: 'FLIPPED ACADEMY (Class 1-12)', rating: 4.9, reviews: 66 }), cfg)
    expect(r.score).toBe(2 + 2 + 3)
    expect(r.pass).toBe(true)
    expect(r.pitch).toBe('new-site')
  })

  it('drops a big-brand franchise even with strong reviews', () => {
    const r = scoreLead(emptyLead({ name: 'Unacademy Centre Indirapuram', rating: 4.8, reviews: 900 }), cfg)
    expect(r.pass).toBe(false)
    expect(r.reasons.join(' ')).toMatch(/franchise/)
  })

  it('treats a real website as a redesign pitch and a business.site page as weak', () => {
    const strong = scoreLead(
      emptyLead({ name: 'Smart Achievers', rating: 4.7, reviews: 150, website: 'https://smartachievers.in', fees: 'listed' }),
      cfg,
    )
    expect(strong.pitch).toBe('redesign')
    expect(websiteKind('https://foo.business.site', cfg.weakWebsiteHosts)).toBe('weak')
    expect(websiteKind('', cfg.weakWebsiteHosts)).toBe('none')
  })

  it('drops low-signal businesses', () => {
    const r = scoreLead(emptyLead({ name: 'Tiny Tuitions', rating: 4.1, reviews: 6, website: 'https://tiny.com' }), cfg)
    expect(r.pass).toBe(false)
  })

  it('matches franchise brands on whole words only', () => {
    expect(franchiseBrand('Allen Career Institute', cfg.franchiseBrands)).toBe('allen')
    expect(franchiseBrand('Excellence Classes', cfg.franchiseBrands)).toBeNull()
    expect(franchiseBrand('Promotion Academy', cfg.franchiseBrands)).toBeNull()
  })
})
