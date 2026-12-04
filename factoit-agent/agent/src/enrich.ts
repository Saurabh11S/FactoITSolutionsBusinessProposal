import fs from 'node:fs'
import path from 'node:path'
import type { Page } from 'playwright-core'
import { assertNotBlocked, humanDelay } from './browser.js'
import { auditSite, auditSummary, judgeSite, type SiteSignals, type SiteVerdict } from './audit.js'
import { CACHE_DIR, LEADS_JSON_DIR, loadScoring } from './config.js'
import { hostOf, websiteKind } from './score.js'
import type { Store } from './sheet.js'
import type { Lead } from './types.js'

/** Raw text from the business's own pages. Kept in data/cache/<id>.json; Claude reads it when building the preview. */
export interface EnrichCache {
  fetchedAt: string
  pages: { url: string; text: string }[]
  emails: string[]
  social: string[]
  audit?: { signals: SiteSignals; verdict: SiteVerdict }
}

const EMAIL_RE = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi
const JUNK_EMAIL = /(example\.|sentry|wixpress|godaddy|domain\.com|yourname|email\.com|@2x|\.png|\.jpg|\.webp)/i
const SOCIAL_RE = /https?:\/\/(www\.)?(facebook\.com|instagram\.com|youtube\.com|linkedin\.com|x\.com|twitter\.com)\/[^\s"'<>&;,)\]\\]+/gi
const SUBPAGE_RE = /contact|about|course|fee|faculty|teacher|result|admission|batch/i

export function readCache(id: string): EnrichCache | null {
  const f = path.join(CACHE_DIR, `${id}.json`)
  return fs.existsSync(f) ? (JSON.parse(fs.readFileSync(f, 'utf8')) as EnrichCache) : null
}

/** Reads the lead's own website (home page plus up to 3 relevant sub-pages) for emails, social links and text. No AI here. */
export async function enrichLead(page: Page, store: Store, lead: Lead) {
  fs.mkdirSync(CACHE_DIR, { recursive: true })
  const cache: EnrichCache = { fetchedAt: new Date().toISOString(), pages: [], emails: [], social: [] }

  // A real website (not a Facebook/Justdial/business.site page) is checked first.
  // If it already does everything our template offers, there is nothing to sell: drop the lead.
  if (websiteKind(lead.website, loadScoring().weakWebsiteHosts) === 'ok') {
    const signals = await auditSite(page, lead.website)
    const verdict = judgeSite(signals)
    cache.audit = { signals, verdict }
    if (verdict.good) {
      fs.writeFileSync(path.join(CACHE_DIR, `${lead.id}.json`), JSON.stringify(cache, null, 2))
      if (lead.slug) fs.rmSync(path.join(LEADS_JSON_DIR, `${lead.slug}.json`), { force: true })
      store.update(
        lead.id,
        {
          status: 'dropped',
          site_audit: auditSummary(verdict),
          preview_url: '',
          preview_expires: '',
          msg_en: '',
          msg_hi: '',
          followup_en: '',
          followup_hi: '',
        },
        'dropped',
        'already has a good website (secure, mobile-friendly, WhatsApp, booking, up to date)',
      )
      console.log(`    dropped: already has a good website`)
      return
    }
    lead.site_audit = auditSummary(verdict)
    console.log(`    website gaps: ${verdict.gaps.join('; ')}`)
  }

  if (lead.website) {
    try {
      await visit(page, lead.website, cache)
      const home = hostOf(lead.website)
      const links = await page.$$eval('a[href]', (as) => as.map((a) => (a as HTMLAnchorElement).href))
      const sub = [...new Set(links)]
        .filter((h) => {
          try {
            return hostOf(h) === home && SUBPAGE_RE.test(new URL(h).pathname)
          } catch {
            return false
          }
        })
        .slice(0, 3)
      for (const url of sub) {
        await humanDelay()
        await visit(page, url, cache)
      }
    } catch (err) {
      console.warn(`  Could not read ${lead.website}: ${(err as Error).message.split('\n')[0]}`)
    }
  }

  fs.writeFileSync(path.join(CACHE_DIR, `${lead.id}.json`), JSON.stringify(cache, null, 2))
  store.update(
    lead.id,
    {
      email: lead.email || cache.emails[0] || '',
      social: [...new Set([...lead.social.split(/\s+/).filter(Boolean), ...cache.social])].slice(0, 5).join(' '),
      site_audit: lead.site_audit,
      status: 'enriched',
    },
    'enriched',
    `${cache.pages.length} pages, ${cache.emails.length} emails, ${cache.social.length} social links`,
  )
}

async function visit(page: Page, url: string, cache: EnrichCache) {
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 25000 })
  await assertNotBlocked(page)
  await page.waitForTimeout(1500)
  const { text, html } = await page.evaluate(() => ({
    text: (document.body?.innerText ?? '').replace(/\n{3,}/g, '\n\n').slice(0, 20000),
    html: document.documentElement.outerHTML.slice(0, 400000),
  }))
  cache.pages.push({ url: page.url(), text })
  const emails = [...html.matchAll(EMAIL_RE)].map((m) => m[0].toLowerCase()).filter((e) => !JUNK_EMAIL.test(e))
  cache.emails = [...new Set([...cache.emails, ...emails])]
  const social = [...html.matchAll(SOCIAL_RE)].map((m) => m[0].replace(/[\\"').,;]+$/, '')).filter((u) => !/sharer|share\?|intent|plugins|dialog/i.test(u))
  cache.social = [...new Set([...cache.social, ...social])]
}
