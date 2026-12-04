import path from 'node:path'
import type { Page } from 'playwright-core'
import { assertNotBlocked, handleConsent, humanDelay } from './browser.js'
import { SCREENSHOT_DIR, loadSettings, type Target } from './config.js'
import { waCheckLink } from './phone.js'
import { slugify, type Store } from './sheet.js'
import { emptyLead, type Lead } from './types.js'

interface Card {
  name: string
  href: string
  sponsored: boolean
}

export interface Listing {
  name: string
  category: string
  address: string
  phone: string
  website: string
  rating: number | ''
  reviews: number | ''
  hours: string
  closed: boolean
  lat: number | ''
  lng: number | ''
}

const today = () => new Date().toISOString().slice(0, 10)

/** Searches Google Maps for one target row and adds new listings to the store. Returns how many were added. */
export async function findForTarget(page: Page, store: Store, target: Target, opts: { limit?: number } = {}): Promise<number> {
  const s = loadSettings().find
  const foundToday = store.leads.filter((l) => l.found_at.startsWith(today())).length
  const budget = Math.min(opts.limit ?? s.resultsPerSearch, s.dailyListingCap - foundToday)
  if (budget <= 0) {
    console.log(`Daily listing cap (${s.dailyListingCap}) reached. Skipping ${target.area}.`)
    return 0
  }

  const query = `${target.niche} in ${target.area}, ${target.city}`
  console.log(`\nSearching Google Maps: "${query}" (up to ${budget} new listings)`)
  await page.goto(`https://www.google.com/maps/search/${encodeURIComponent(query)}?hl=en`, { waitUntil: 'domcontentloaded' })
  await handleConsent(page)
  await assertNotBlocked(page)

  const cards = await collectCards(page, budget * 2)
  const branchCount = countBranches(cards.map((c) => c.name))
  console.log(`Found ${cards.length} results in the list.`)

  let added = 0
  for (const card of cards) {
    if (added >= budget) break
    if (store.hasMapsUrl(card.href)) continue

    await humanDelay()
    await page.goto(card.href, { waitUntil: 'domcontentloaded' })
    await assertNotBlocked(page)
    try {
      await page.locator('h1').first().waitFor({ timeout: 15000 })
    } catch {
      console.warn(`  Could not open ${card.name}, skipping.`)
      continue
    }
    await page.waitForTimeout(1200)

    const listing = await readListing(page)
    const id = store.nextId()
    const slug = store.uniqueSlug(slugify(listing.name || card.name))
    const shotRel = `screenshots/${id}-${slug}.png`
    try {
      await page.locator('div[role="main"]').first().screenshot({ path: path.join(SCREENSHOT_DIR, `${id}-${slug}.png`) })
    } catch {
      // screenshots are nice to have
    }
    const reviewSnippets = await readReviewSnippets(page)

    store.add(
      emptyLead({
        id,
        slug,
        name: listing.name || card.name,
        niche: target.niche,
        city: target.city,
        area: target.area,
        category: listing.closed ? `${listing.category} (closed)` : listing.category,
        address: listing.address,
        lat: listing.lat,
        lng: listing.lng,
        maps_url: card.href,
        rating: listing.rating,
        reviews: listing.reviews,
        phone: listing.phone,
        whatsapp_link: waCheckLink(listing.phone),
        website: listing.website,
        has_ads: card.sponsored ? 'yes' : '',
        branches: branchCount.get(normName(card.name)) ?? 1,
        review_snippets: reviewSnippets.join('\n---\n'),
        screenshot: shotRel,
        notes: [listing.hours && `Hours: ${listing.hours}`, listing.closed && 'Listing shows closed'].filter(Boolean).join(' | '),
        found_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      }),
    )
    added++
    console.log(
      `  + ${listing.name}  ${listing.rating || '-'}★ (${listing.reviews || 0})  ${listing.phone || 'no phone'}  ${listing.website ? 'has website' : 'NO WEBSITE'}`,
    )
  }
  return added
}

/** Re-reads an existing lead's Google listing (rating, reviews, phone, website, hours, review text). */
export async function refreshLead(page: Page, store: Store, lead: Lead) {
  await page.goto(lead.maps_url, { waitUntil: 'domcontentloaded' })
  await assertNotBlocked(page)
  await page.locator('h1').first().waitFor({ timeout: 15000 })
  await page.waitForTimeout(1500)
  const l = await readListing(page)
  const reviews = await readReviewSnippets(page)
  const notes = lead.notes.replace(/Hours: [^|]*\|?\s*/, '').trim()
  store.update(
    lead.id,
    {
      rating: l.rating || lead.rating,
      reviews: l.reviews || lead.reviews,
      phone: l.phone || lead.phone,
      whatsapp_link: waCheckLink(l.phone || lead.phone),
      website: l.website || lead.website,
      address: l.address || lead.address,
      review_snippets: reviews.length ? reviews.join('\n---\n') : lead.review_snippets,
      notes: [l.hours && `Hours: ${l.hours}`, notes].filter(Boolean).join(' | '),
    },
    'refreshed',
    `${l.rating}★ (${l.reviews}), ${reviews.length} review texts`,
  )
  console.log(`  ${lead.name}: ${l.rating}★ (${l.reviews}), hours: ${l.hours || '-'}, ${reviews.length} review texts`)
}

async function collectCards(page: Page, want: number): Promise<Card[]> {
  const feed = page.locator('div[role="feed"]').first()
  try {
    await feed.waitFor({ timeout: 15000 })
  } catch {
    // A very specific query can open a single place directly.
    if (await page.locator('h1').count()) {
      return [{ name: (await page.locator('h1').first().textContent()) ?? '', href: page.url(), sponsored: false }]
    }
    return []
  }

  let last = 0
  let stale = 0
  for (let i = 0; i < 40; i++) {
    const count = await page.locator('div[role="feed"] a.hfpxzc').count()
    const end = await page.getByText(/reached the end of the list/i).count()
    if (count >= want || end) break
    stale = count === last ? stale + 1 : 0
    if (stale >= 4) break
    last = count
    await feed.evaluate((el) => el.scrollBy(0, 2500))
    await page.waitForTimeout(1200 + Math.random() * 800)
  }

  return (await page.evaluate(`Array.from(document.querySelectorAll('div[role="feed"] a.hfpxzc')).map(function (a) {
    var card = a.closest('div[role="feed"] > div') || a.parentElement
    return { name: a.getAttribute('aria-label') || '', href: a.href, sponsored: /\\bSponsored\\b/.test(card ? card.textContent : '') }
  })`)) as Card[]
}

// Runs inside the page. Kept as plain JS text because tsx injects a `__name` helper into
// named inner functions, which does not exist in the browser.
const LISTING_SCRIPT = `(() => {
  var q = function (s) { return document.querySelector(s) }
  var text = function (s) { var e = q(s); return e && e.textContent ? e.textContent.trim() : '' }
  var attr = function (s, a) { var e = q(s); return (e && e.getAttribute(a)) || '' }
  var website = q('a[data-item-id="authority"]') ? q('a[data-item-id="authority"]').href : ''
  if (website.indexOf('/url?') !== -1) {
    try { website = new URL(website).searchParams.get('q') || website } catch (e) {}
  }
  var main = q('div[role="main"]')
  return {
    name: text('h1'),
    category: text('button[jsaction*="category"]'),
    address: attr('button[data-item-id="address"]', 'aria-label').replace(/^Address:\\s*/i, ''),
    phone: attr('button[data-item-id^="phone:tel:"]', 'aria-label').replace(/^Phone:\\s*/i, '') ||
      attr('button[data-item-id^="phone:tel:"]', 'data-item-id').replace('phone:tel:', ''),
    website: website,
    ratingText: text('div.F7nice'),
    reviewsLabel: attr('div.F7nice span[aria-label*="review"]', 'aria-label') || attr('button[aria-label*="reviews"]', 'aria-label'),
    hoursRows: main ? Array.from(main.querySelectorAll('table tr')).map(function (tr) { return tr.innerText.replace(/\\s+/g, ' ').trim() }) : [],
    closed: /Permanently closed|Temporarily closed/i.test(main ? main.innerText.slice(0, 2000) : '')
  }
})()`

export async function readListing(page: Page): Promise<Listing> {
  const raw = (await page.evaluate(LISTING_SCRIPT)) as {
    name: string
    category: string
    address: string
    phone: string
    website: string
    ratingText: string
    reviewsLabel: string
    hoursRows: string[]
    closed: boolean
  }

  const rating = raw.ratingText.match(/\b([1-5][.,]\d)\b/)
  const reviews = raw.reviewsLabel.match(/([\d,]+)\s*review/i) || raw.ratingText.match(/\(([\d,]+)\)/)
  const coords = page.url().match(/!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/) || page.url().match(/@(-?\d+\.\d+),(-?\d+\.\d+)/)

  return {
    name: clean(raw.name),
    category: clean(raw.category),
    address: clean(raw.address),
    phone: raw.phone.replace(/[^\d+ ]/g, '').trim(),
    website: raw.website.startsWith('http') ? raw.website : '',
    rating: rating ? Number(rating[1].replace(',', '.')) : '',
    reviews: reviews ? Number(reviews[1].replace(/,/g, '')) : '',
    hours: formatHours(raw.hoursRows),
    closed: raw.closed,
    lat: coords ? Number(coords[1]) : '',
    lng: coords ? Number(coords[2]) : '',
  }
}

/** Public review text, used only as input for paraphrased themes. Never shown verbatim on a preview. */
export async function readReviewSnippets(page: Page): Promise<string[]> {
  try {
    const tab = page.getByRole('tab', { name: /reviews/i }).first()
    await tab.waitFor({ timeout: 10000 })
    await tab.click()
    await page.locator('.wiI7pd').first().waitFor({ timeout: 12000 })
    await page.waitForTimeout(1500)
    const texts = await page.$$eval('.wiI7pd', (els) => els.map((e) => e.textContent?.trim() ?? ''))
    return texts.filter((t) => t.length > 20).slice(0, 8).map((t) => t.slice(0, 600))
  } catch {
    return []
  }
}

/** Google text contains direction marks and narrow no-break spaces; normalise them. */
export function clean(s: string) {
  return s
    .replace(/[​-‏‪-‮⁠﻿-]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
}

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']

/** Turns Google's hours table into "Mon–Sat 11:30 AM–8 PM, Sun Closed". Holiday notes are dropped. */
export function formatHours(rows: string[]): string {
  const byDay = new Map<string, string>()
  for (const row of rows) {
    const day = DAYS.find((d) => row.startsWith(d))
    if (!day) continue
    const value = clean(
      row
        .slice(day.length)
        .replace(/\(.*?\)/g, '')
        .replace(/Hours might differ/i, ''),
    )
    byDay.set(day, value || 'Closed')
  }
  if (!byDay.size) return ''
  const groups: { from: string; to: string; value: string }[] = []
  for (const d of DAYS) {
    const v = byDay.get(d)
    if (!v) continue
    const last = groups[groups.length - 1]
    if (last && last.value === v && DAYS.indexOf(d) === DAYS.indexOf(last.to) + 1) last.to = d
    else groups.push({ from: d, to: d, value: v })
  }
  return groups.map((g) => `${g.from.slice(0, 3)}${g.to !== g.from ? `–${g.to.slice(0, 3)}` : ''} ${g.value}`).join(', ')
}

function normName(name: string) {
  return name
    .toLowerCase()
    .split(/[-|(,:]/)[0]
    .replace(/[^a-z0-9 ]/g, '')
    .trim()
}

function countBranches(names: string[]) {
  const m = new Map<string, number>()
  for (const n of names) m.set(normName(n), (m.get(normName(n)) ?? 0) + 1)
  return m
}
