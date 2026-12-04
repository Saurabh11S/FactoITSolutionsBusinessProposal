import { loadSettings } from './config.js'
import { slugify } from './sheet.js'
import type { Lead } from './types.js'

/**
 * Each business gets its own folder in the proposal repo (businesses/<project>) and its own
 * Vercel project with the same name. Vercel serves the `preview` branch at a fixed address:
 *   https://<project>-git-<branch>-<scope>.vercel.app
 * Vercel shortens hostnames longer than 63 characters (and adds a random hash), so the project
 * name is kept short enough for the address to be predictable before it exists.
 */
export function projectName(lead: Pick<Lead, 'name' | 'slug'>): string {
  const { branch, vercelScope } = loadSettings().previews
  const max = 63 - `-git-${branch}-${vercelScope}`.length
  const base = slugify(lead.name.split(/\s[-|–]\s|\s\|\s/)[0]) || lead.slug
  if (base.length <= max) return base
  // Cut at a word boundary.
  const cut = base.slice(0, max)
  return cut.includes('-') ? cut.slice(0, cut.lastIndexOf('-')) : cut
}

export function previewUrl(lead: Pick<Lead, 'name' | 'slug'>): string {
  const { branch, vercelScope } = loadSettings().previews
  return `https://${projectName(lead)}-git-${branch}-${vercelScope}.vercel.app`
}
