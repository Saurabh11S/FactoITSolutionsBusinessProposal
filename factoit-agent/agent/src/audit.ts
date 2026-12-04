import type { Page } from 'playwright-core'

/** Measurable facts about a business's existing website, collected by the agent's browser. */
export interface SiteSignals {
  url: string
  https: boolean
  mobileViewport: boolean
  mobileOverflow: boolean
  loadMs: number
  whatsapp: boolean
  booking: boolean
  phoneLink: boolean
  copyrightYear: number | null
  hindi: boolean
  error?: string
}

export interface SiteVerdict {
  /** Concrete gaps a parent would notice. Empty means the site already does what our template offers. */
  gaps: string[]
  /** Nice-to-have points that alone do not justify a pitch. */
  minor: string[]
  good: boolean
}

// Runs inside the page (plain JS text: tsx would inject helpers that do not exist in the browser).
const SIGNALS_SCRIPT = `(() => {
  var html = document.documentElement.outerHTML
  var text = document.body ? document.body.innerText : ''
  var links = Array.from(document.querySelectorAll('a[href]')).map(function (a) { return a.getAttribute('href') || '' })
  var clickable = Array.from(document.querySelectorAll('a, button, input[type=submit]')).map(function (e) { return (e.innerText || e.value || '').trim() }).join(' | ')
  var years = []
  var re = /(?:©|&copy;|copyright)\\s*(?:\\d{4}\\s*[-–]\\s*)?(\\d{4})/gi
  var m
  while ((m = re.exec(text + ' ' + html)) !== null) years.push(parseInt(m[1], 10))
  return {
    mobileViewport: !!document.querySelector('meta[name="viewport"]'),
    whatsapp: /wa\\.me\\/|api\\.whatsapp\\.com|whatsapp/i.test(html),
    booking: /book|enquir|inquir|enrol|admission|register|demo|apply now|get in touch|contact us/i.test(clickable) || !!document.querySelector('form input, form textarea'),
    phoneLink: links.some(function (h) { return h.indexOf('tel:') === 0 }),
    copyrightYear: years.length ? Math.max.apply(null, years) : null,
    hindi: /[\\u0900-\\u097F]{3,}/.test(text)
  }
})()`

/** Opens the site's home page (desktop, then phone width) and records the signals. */
export async function auditSite(page: Page, url: string): Promise<SiteSignals> {
  const start = Date.now()
  try {
    await page.goto(url, { waitUntil: 'load', timeout: 30000 })
  } catch (err) {
    return {
      url,
      https: url.startsWith('https'),
      mobileViewport: false,
      mobileOverflow: false,
      loadMs: Date.now() - start,
      whatsapp: false,
      booking: false,
      phoneLink: false,
      copyrightYear: null,
      hindi: false,
      error: (err as Error).message.split('\n')[0],
    }
  }
  const loadMs = Date.now() - start
  const finalUrl = page.url()
  const s = (await page.evaluate(SIGNALS_SCRIPT)) as Omit<SiteSignals, 'url' | 'https' | 'loadMs' | 'mobileOverflow'>

  const desktop = page.viewportSize()
  await page.setViewportSize({ width: 390, height: 844 })
  await page.waitForTimeout(1200)
  const mobileOverflow = (await page.evaluate('document.documentElement.scrollWidth - window.innerWidth')) as number > 8
  if (desktop) await page.setViewportSize(desktop)

  return { url: finalUrl, https: finalUrl.startsWith('https://'), loadMs, mobileOverflow, ...s }
}

/** Turns signals into the gaps we could genuinely fix. */
export function judgeSite(s: SiteSignals, now = new Date()): SiteVerdict {
  const gaps: string[] = []
  const minor: string[] = []
  if (s.error) gaps.push(`website did not load (${s.error.slice(0, 80)})`)
  else {
    if (!s.https) gaps.push('not secure: browsers show "Not secure" (no HTTPS)')
    if (!s.mobileViewport || s.mobileOverflow) gaps.push('not mobile-friendly: the page does not fit a phone screen')
    if (!s.whatsapp) gaps.push('no WhatsApp button for parents')
    if (!s.booking) gaps.push('no way to book a demo class or send an enquiry')
    if (s.copyrightYear && s.copyrightYear < now.getFullYear() - 2) gaps.push(`looks outdated (© ${s.copyrightYear})`)
    if (s.loadMs > 8000) gaps.push(`slow to load (${(s.loadMs / 1000).toFixed(1)} s)`)
    if (!s.hindi) minor.push('English only, no Hindi')
    if (!s.phoneLink) minor.push('phone number is not tap-to-call')
  }
  return { gaps, minor, good: gaps.length === 0 }
}

export function auditSummary(v: SiteVerdict) {
  if (v.good) return `good website${v.minor.length ? ` (minor: ${v.minor.join('; ')})` : ''}`
  return [...v.gaps, ...v.minor.map((m) => `minor: ${m}`)].join('; ')
}
