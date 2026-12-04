import path from 'node:path'
import { chromium, type BrowserContext, type Page } from 'playwright-core'
import { DATA_DIR, loadSettings } from './config.js'

/**
 * Drives the Chrome (or Edge) already installed on this PC, with its own profile in data/.browser
 * so your normal browser profile is never touched. The window is visible by default.
 */
export async function openBrowser(): Promise<{ context: BrowserContext; page: Page; close: () => Promise<void> }> {
  const s = loadSettings().find
  const context = await chromium.launchPersistentContext(path.join(DATA_DIR, '.browser'), {
    channel: s.browserChannel,
    headless: s.headless,
    viewport: { width: 1280, height: 900 },
    locale: 'en-IN',
    timezoneId: 'Asia/Kolkata',
    args: ['--lang=en-IN'],
  })
  const page = context.pages()[0] ?? (await context.newPage())
  page.setDefaultTimeout(20000)
  return { context, page, close: () => context.close() }
}

export function humanDelay(): Promise<void> {
  const s = loadSettings().find
  const ms = s.minDelayMs + Math.random() * (s.maxDelayMs - s.minDelayMs)
  return new Promise((r) => setTimeout(r, ms))
}

export class BlockedError extends Error {}

/** Google shows /sorry/ or a reCAPTCHA when it suspects automation: stop the run cleanly. */
export async function assertNotBlocked(page: Page) {
  const url = page.url()
  if (url.includes('/sorry/') || (await page.locator('iframe[src*="recaptcha"]').count()) > 0) {
    throw new BlockedError('Google is showing a captcha. Stopping this run; try again later or solve it in the open window.')
  }
}

/** Accepts or rejects the Google consent screen if it appears (EU-style consent can show on some networks). */
export async function handleConsent(page: Page) {
  if (!page.url().includes('consent.')) return
  const btn = page.getByRole('button', { name: /reject all|accept all/i }).first()
  if (await btn.count()) {
    await btn.click()
    await page.waitForLoadState('domcontentloaded')
  }
}
