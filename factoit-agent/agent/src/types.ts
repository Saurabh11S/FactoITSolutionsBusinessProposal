export const STATUSES = [
  'found',
  'scored',
  'dropped',
  'enriched',
  'built',
  'queued',
  'approved',
  'skipped',
  'sent',
  'replied',
  'call',
  'won',
  'lost',
  'closed',
  'opted_out',
] as const
export type Status = (typeof STATUSES)[number]

/** One row of the Leads sheet. Every field is a plain string/number so it maps 1:1 to Excel. */
export interface Lead {
  id: string
  slug: string
  name: string
  niche: string
  city: string
  area: string
  category: string
  address: string
  lat: number | ''
  lng: number | ''
  maps_url: string
  rating: number | ''
  reviews: number | ''
  phone: string
  whatsapp_link: string
  website: string
  email: string
  owner: string
  courses: string
  batches: string
  fees: string
  social: string
  has_ads: string // 'yes' | 'no' | ''
  paid_listing: string // 'yes' | 'no' | ''
  branches: number | ''
  franchise: string // 'yes' | 'no' | ''
  review_snippets: string // raw public review text, newline separated (input for paraphrasing only)
  score: number | ''
  score_reasons: string
  site_audit: string // for leads with their own website: what the site lacks, e.g. "no WhatsApp button; not mobile-friendly"
  status: Status
  screenshot: string
  preview_url: string
  preview_expires: string
  msg_en: string
  msg_hi: string
  followup_en: string
  followup_hi: string
  channel: string // 'whatsapp' | 'email' | ''
  found_at: string
  sent_at: string
  followup_n: number
  next_followup: string
  reply: string
  notes: string
  opted_out: string // 'yes' | ''
  updated_at: string
}

export const LEAD_COLUMNS: (keyof Lead)[] = [
  'id',
  'slug',
  'name',
  'status',
  'score',
  'score_reasons',
  'site_audit',
  'niche',
  'city',
  'area',
  'category',
  'rating',
  'reviews',
  'phone',
  'whatsapp_link',
  'website',
  'email',
  'owner',
  'courses',
  'batches',
  'fees',
  'social',
  'has_ads',
  'paid_listing',
  'branches',
  'franchise',
  'address',
  'lat',
  'lng',
  'maps_url',
  'review_snippets',
  'screenshot',
  'preview_url',
  'preview_expires',
  'msg_en',
  'msg_hi',
  'followup_en',
  'followup_hi',
  'channel',
  'found_at',
  'sent_at',
  'followup_n',
  'next_followup',
  'reply',
  'notes',
  'opted_out',
  'updated_at',
]

const NUMERIC: (keyof Lead)[] = ['lat', 'lng', 'rating', 'reviews', 'branches', 'score']

export function emptyLead(partial: Partial<Lead> = {}): Lead {
  const base = Object.fromEntries(LEAD_COLUMNS.map((c) => [c, ''])) as unknown as Lead
  base.status = 'found'
  base.followup_n = 0
  return { ...base, ...partial }
}

export function coerceLead(raw: Record<string, unknown>): Lead {
  const lead = emptyLead()
  for (const col of LEAD_COLUMNS) {
    const v = raw[col]
    if (v === undefined || v === null || v === '') continue
    if (NUMERIC.includes(col)) {
      const n = Number(v)
      ;(lead as unknown as Record<string, unknown>)[col] = Number.isFinite(n) ? n : ''
    } else if (col === 'followup_n') {
      lead.followup_n = Number(v) || 0
    } else {
      ;(lead as unknown as Record<string, unknown>)[col] = typeof v === 'object' ? JSON.stringify(v) : String(v)
    }
  }
  return lead
}

export interface LogEntry {
  timestamp: string
  lead_id: string
  action: string
  detail: string
}
