/**
 * Hand-off between the agent and Claude (Claude Code, triggered manually; no API key).
 *
 *   prepare  → data/work/<id>.json        everything known about the lead + where to write the answer
 *   (Claude) → data/work/<id>.out.json    facts, preview copy (EN + HI) and messages, in the WorkOutput shape
 *   apply    → validates the answer, writes template/src/leads/<slug>.json and updates leads.xlsx
 */
import fs from 'node:fs'
import path from 'node:path'
import { z } from 'zod'
import { LEADS_JSON_DIR, WORK_DIR, loadScoring, loadSettings, loadTargets } from './config.js'
import { readCache } from './enrich.js'
import { parseIndianPhone } from './phone.js'
import { previewUrl } from './previews.js'
import { scoreLead, websiteKind } from './score.js'
import type { Store } from './sheet.js'
import type { Lead } from './types.js'

const s = z.string()
const Content = z.object({
  hero: z.object({ kicker: s, title: s.min(1), titleAccent: s.min(1), lead: s.min(1) }),
  marquee: z.array(s),
  highlights: z.array(z.object({ title: s, text: s })).min(1),
  courses: z.array(z.object({ name: s, detail: s })),
  batches: z.array(z.object({ name: s, timing: s })),
  faculty: z.array(z.object({ name: s, role: s })),
  results: z.array(z.object({ text: s, source: s })),
  fees: z.array(z.object({ item: s, amount: s, note: s })),
  reviewThemes: z.array(s),
  reviewCards: z.array(z.object({ tag: s, text: s })),
  faq: z.array(z.object({ q: s, a: s })),
  demoMessage: s.min(1),
  beforeAfter: z.object({ today: z.array(s), withSite: z.array(s) }),
})

const Facts = z.object({
  owner: s,
  email: s,
  branches: z.number().int().min(0),
  courses: z.array(s),
  batches: z.array(s),
  fees: z.array(s),
})

/** Claude's decision not to pitch (e.g. the website is already good and we cannot clearly improve it). */
const SkipOutput = z.object({
  decision: z.literal('skip'),
  reason: s.min(10),
  facts: Facts.optional(),
})

const PitchOutput = z.object({
  decision: z.literal('pitch'),
  /** Required when the lead already has its own website: the concrete things the new site fixes. */
  improvements: z.array(s).default([]),
  facts: z.object({
    owner: s,
    email: s,
    branches: z.number().int().min(0),
    courses: z.array(s),
    batches: z.array(s),
    fees: z.array(s),
  }),
  preview: z.object({ nameHi: s, en: Content, hi: Content }),
  messages: z.object({ msg_en: s.min(1), msg_hi: s.min(1), followup_en: s.min(1), followup_hi: s.min(1) }),
  /** Optional remark for the person approving. Shown in the dashboard. */
  note: s.optional(),
})

export const WorkOutput = z.discriminatedUnion('decision', [PitchOutput, SkipOutput])
export type WorkOutput = z.infer<typeof WorkOutput>
export type PitchOutput = z.infer<typeof PitchOutput>
export const PitchOutputSchema = PitchOutput

const outFile = (id: string) => path.join(WORK_DIR, `${id}.out.json`)

/** Writes a work file for each enriched lead. Returns the lead ids prepared. */
export function prepareWork(store: Store, leads: Lead[]) {
  fs.mkdirSync(WORK_DIR, { recursive: true })
  const settings = loadSettings()
  const cfg = loadScoring()
  const ids: string[] = []
  for (const lead of leads) {
    const cache = readCache(lead.id)
    const target = loadTargets().find((t) => t.city === lead.city && t.area === lead.area)
    const pack = {
      instructions: 'Follow .claude/skills/factoit-run/SKILL.md. Write your answer to output_file. Use only the facts below.',
      output_file: outFile(lead.id),
      id: lead.id,
      slug: lead.slug,
      preview_url: previewUrl(lead),
      languages: (target?.lang ?? 'en+hi').split('+'),
      sender: settings.sender,
      business: {
        name: lead.name,
        category: lead.category,
        area: lead.area,
        city: lead.city,
        address: lead.address,
        phone: lead.phone,
        rating: lead.rating,
        reviews: lead.reviews,
        hours: lead.notes.match(/Hours: ([^|]+)/)?.[1]?.trim() ?? '',
        website: lead.website,
        website_kind: websiteKind(lead.website, cfg.weakWebsiteHosts),
        pitch: scoreLead(lead, cfg).pitch,
        email_found: lead.email,
        social: lead.social,
      },
      website_check: cache?.audit
        ? { gaps: cache.audit.verdict.gaps, minor: cache.audit.verdict.minor, signals: cache.audit.signals }
        : null,
      public_review_text: lead.review_snippets ? lead.review_snippets.split('\n---\n') : [],
      own_website_pages: (cache?.pages ?? []).map((p) => ({ url: p.url, text: p.text.slice(0, 8000) })),
    }
    fs.writeFileSync(path.join(WORK_DIR, `${lead.id}.json`), JSON.stringify(pack, null, 2))
    store.record(lead.id, 'prepared', `data/work/${lead.id}.json`)
    ids.push(lead.id)
  }
  return ids
}

export interface ApplyResult {
  applied: string[]
  skipped: string[]
  failed: { id: string; problems: string[] }[]
}

/** A lead that already has its own website is pitched only with at least two concrete improvements. */
export function checkImprovements(lead: Lead, out: PitchOutput): string[] {
  if (websiteKind(lead.website, loadScoring().weakWebsiteHosts) !== 'ok') return []
  return out.improvements.length >= 2
    ? []
    : ['improvements: this lead already has a website. List at least 2 concrete improvements, or use decision "skip" with a reason.']
}

/** Imports every data/work/*.out.json that passes validation. Bad files stay in place with the problems printed. */
export function applyWork(store: Store): ApplyResult {
  const result: ApplyResult = { applied: [], skipped: [], failed: [] }
  if (!fs.existsSync(WORK_DIR)) return result
  const doneDir = path.join(WORK_DIR, 'done')
  fs.mkdirSync(doneDir, { recursive: true })

  for (const file of fs.readdirSync(WORK_DIR).filter((f) => f.endsWith('.out.json'))) {
    const id = file.replace('.out.json', '')
    const lead = store.byId(id)
    const fail = (problems: string[]) => result.failed.push({ id, problems })
    if (!lead) {
      fail([`No lead ${id} in leads.xlsx`])
      continue
    }

    let parsed: WorkOutput
    try {
      const raw = JSON.parse(fs.readFileSync(path.join(WORK_DIR, file), 'utf8'))
      const r = WorkOutput.safeParse(raw)
      if (!r.success) {
        fail(r.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`))
        continue
      }
      parsed = r.data
    } catch (err) {
      fail([`Not valid JSON: ${(err as Error).message}`])
      continue
    }

    const moveDone = () => {
      for (const name of [file, `${id}.json`]) {
        const from = path.join(WORK_DIR, name)
        if (fs.existsSync(from)) fs.renameSync(from, path.join(doneDir, name))
      }
    }

    if (parsed.decision === 'skip') {
      // No pitch: remove any earlier preview and drop the lead with the reason.
      fs.rmSync(path.join(LEADS_JSON_DIR, `${lead.slug}.json`), { force: true })
      store.update(
        lead.id,
        { status: 'dropped', preview_url: '', preview_expires: '', msg_en: '', msg_hi: '', followup_en: '', followup_hi: '', notes: [lead.notes, `Claude: ${parsed.reason}`].filter(Boolean).join(' | ') },
        'dropped',
        parsed.reason,
      )
      moveDone()
      result.skipped.push(id)
      continue
    }

    const problems = [...checkMessages(lead, parsed), ...checkImprovements(lead, parsed)]
    if (problems.length) {
      fail(problems)
      continue
    }

    writePreview(lead, parsed)
    const settings = loadSettings()
    const expires = addDays(new Date(), settings.previews.ttlDays)
    const f = parsed.facts
    store.update(
      lead.id,
      {
        owner: lead.owner || f.owner,
        email: lead.email || f.email,
        branches: f.branches > (Number(lead.branches) || 0) ? f.branches : lead.branches,
        courses: lead.courses || f.courses.join('; '),
        batches: lead.batches || f.batches.join('; '),
        fees: lead.fees || f.fees.join('; '),
        notes: [lead.notes, parsed.improvements.length ? `Improvements: ${parsed.improvements.join('; ')}` : '', parsed.note ? `Claude: ${parsed.note}` : '']
          .filter(Boolean)
          .join(' | '),
        ...parsed.messages,
        status: 'built',
        preview_url: previewUrl(lead),
        preview_expires: expires,
      },
      'built',
      `template/src/leads/${lead.slug}.json`,
    )
    // Fees and courses can add points, so the score is refreshed.
    const sc = scoreLead(store.byId(lead.id)!, loadScoring())
    store.update(lead.id, { score: sc.score, score_reasons: sc.reasons.join('; ') })
    moveDone()
    result.applied.push(id)
  }
  return result
}

/** Guardrails on the drafted messages: correct link, opt-out line, sender name, sensible length. */
export function checkMessages(lead: Lead, out: PitchOutput): string[] {
  const url = previewUrl(lead)
  const sender = loadSettings().sender
  const problems: string[] = []
  const m = out.messages
  for (const [k, text] of Object.entries(m)) {
    if (!text.includes(url)) problems.push(`${k}: must contain the preview link ${url}`)
    if (!/STOP/.test(text)) problems.push(`${k}: must contain the STOP opt-out line`)
    if (text.length > 900) problems.push(`${k}: too long (${text.length} characters)`)
  }
  for (const k of ['msg_en', 'msg_hi'] as const) {
    if (sender.name && !m[k].includes(sender.name)) problems.push(`${k}: must be signed with the sender name "${sender.name}"`)
  }
  return problems
}

function writePreview(lead: Lead, out: PitchOutput) {
  const settings = loadSettings()
  const phone = parseIndianPhone(lead.phone)
  const target = loadTargets().find((t) => t.city === lead.city && t.area === lead.area)
  const langs = (target?.lang ?? 'en+hi').split('+').filter((l) => l === 'en' || l === 'hi')
  const month = new Date().toLocaleString('en-IN', { month: 'long', year: 'numeric' })
  const data = {
    slug: lead.slug,
    langs,
    expires: addDays(new Date(), settings.previews.ttlDays),
    sourceNote: `Rating and details from the public Google Maps listing, ${month}.`,
    business: {
      name: lead.name,
      nameHi: out.preview.nameHi,
      category: lead.category || 'Coaching centre',
      area: lead.area,
      city: lead.city,
      address: lead.address,
      phoneDisplay: lead.phone,
      phoneTel: phone?.e164 ?? '',
      whatsapp: phone?.mobile ? phone.e164.slice(1) : '',
      rating: lead.rating || 0,
      reviews: lead.reviews || 0,
      hours: lead.notes.match(/Hours: ([^|]+)/)?.[1]?.trim() ?? '',
      website: lead.website,
      lat: lead.lat || null,
      lng: lead.lng || null,
      mapsUrl: lead.maps_url,
    },
    en: out.preview.en,
    hi: out.preview.hi,
  }
  fs.mkdirSync(LEADS_JSON_DIR, { recursive: true })
  fs.writeFileSync(path.join(LEADS_JSON_DIR, `${lead.slug}.json`), JSON.stringify(data, null, 2))
}

export function addDays(d: Date, days: number) {
  const x = new Date(d)
  x.setDate(x.getDate() + days)
  return x.toISOString().slice(0, 10)
}
