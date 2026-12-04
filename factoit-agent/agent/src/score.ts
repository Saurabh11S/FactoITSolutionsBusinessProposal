import type { ScoringConfig } from './config.js'
import type { Lead } from './types.js'

export interface ScoreResult {
  score: number
  reasons: string[]
  pass: boolean
  pitch: 'new-site' | 'redesign' | 'none'
}

type ScoreInput = Pick<
  Lead,
  'name' | 'rating' | 'reviews' | 'website' | 'courses' | 'batches' | 'fees' | 'has_ads' | 'paid_listing' | 'branches' | 'franchise' | 'category' | 'notes'
>

/** Pure function: how likely is this business to pay for a website? */
export function scoreLead(lead: ScoreInput, cfg: ScoringConfig): ScoreResult {
  const w = cfg.weights
  const reasons: string[] = []
  let score = 0
  const add = (pts: number | undefined, why: string) => {
    if (!pts) return
    score += pts
    reasons.push(`${pts > 0 ? '+' : ''}${pts} ${why}`)
  }

  const reviews = Number(lead.reviews) || 0
  const rating = Number(lead.rating) || 0

  if (reviews >= 100) add(w.reviews100, `${reviews} reviews`)
  else if (reviews >= 50) add(w.reviews50, `${reviews} reviews`)

  if (rating >= 4.5) add(w.rating45, `rating ${rating}`)

  const site = websiteKind(lead.website, cfg.weakWebsiteHosts)
  if (site === 'none') add(w.noWebsite, 'no website on Google')
  else if (site === 'weak') add(w.weakWebsite, `weak website (${hostOf(lead.website)})`)

  if (listCount(lead.courses) + listCount(lead.batches) >= 3) add(w.severalCourses, 'several courses/batches')
  if (lead.fees.trim()) add(w.feesListed, 'fees listed')
  if (isYes(lead.has_ads) || isYes(lead.paid_listing)) add(w.adsOrPaidListing, 'runs ads or paid listing')
  if ((Number(lead.branches) || 0) > 1) add(w.multipleBranches, `${lead.branches} branches`)

  const brand = franchiseBrand(lead.name, cfg.franchiseBrands)
  if (isYes(lead.franchise) || brand) add(w.franchise, `franchise of a big brand${brand ? ` (${brand})` : ''}`)

  if (/permanently closed|temporarily closed/i.test(`${lead.category} ${lead.notes}`)) add(w.permanentlyClosed, 'closed')

  const pass = score >= cfg.threshold
  return { score, reasons, pass, pitch: !pass ? 'none' : site === 'ok' ? 'redesign' : 'new-site' }
}

export function websiteKind(url: string, weakHosts: string[]): 'none' | 'weak' | 'ok' {
  if (!url || !url.trim()) return 'none'
  const host = hostOf(url)
  if (!host) return 'none'
  return weakHosts.some((h) => host === h || host.endsWith(`.${h}`)) ? 'weak' : 'ok'
}

export function hostOf(url: string): string {
  try {
    return new URL(/^https?:/i.test(url) ? url : `https://${url}`).hostname.replace(/^www\./, '').toLowerCase()
  } catch {
    return ''
  }
}

export function franchiseBrand(name: string, brands: string[]): string | null {
  const n = ` ${name.toLowerCase().replace(/[^a-z0-9]+/g, ' ')} `
  return brands.find((b) => n.includes(` ${b.toLowerCase()} `)) ?? null
}

function listCount(s: string) {
  return s
    .split(/[;\n,|]/)
    .map((x) => x.trim())
    .filter(Boolean).length
}

function isYes(v: string) {
  return /^(yes|y|true|1)$/i.test(String(v).trim())
}
