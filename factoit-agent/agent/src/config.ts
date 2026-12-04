import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
export const ROOT = path.resolve(here, '..', '..')
export const DATA_DIR = path.join(ROOT, 'data')
export const CONFIG_DIR = path.join(ROOT, 'config')
export const TEMPLATE_DIR = path.join(ROOT, 'template')
export const LEADS_JSON_DIR = path.join(TEMPLATE_DIR, 'src', 'leads')
export const SCREENSHOT_DIR = path.join(DATA_DIR, 'screenshots')
export const LOG_DIR = path.join(DATA_DIR, 'logs')
export const WORK_DIR = path.join(DATA_DIR, 'work')
export const CACHE_DIR = path.join(DATA_DIR, 'cache')

export interface Settings {
  sender: { name: string; company: string; site: string; whatsapp: string }
  find: {
    resultsPerSearch: number
    dailyListingCap: number
    minDelayMs: number
    maxDelayMs: number
    browserChannel: 'chrome' | 'msedge'
    headless: boolean
  }
  build: { dailyBuildCap: number }
  previews: { repoPath: string; branch: string; vercelScope: string; ttlDays: number }
  followups: { days: number[]; maxSent: number }
  dashboard: { port: number }
}

export interface ScoringConfig {
  threshold: number
  weights: Record<string, number>
  weakWebsiteHosts: string[]
  franchiseBrands: string[]
}

export interface Target {
  wave: number
  city: string
  area: string
  niche: string
  lang: string
  active: boolean
}

function readJson<T>(file: string): T {
  return JSON.parse(fs.readFileSync(path.join(CONFIG_DIR, file), 'utf8')) as T
}

export function loadSettings(): Settings {
  return readJson<Settings>('settings.json')
}

export function loadScoring(): ScoringConfig {
  return readJson<ScoringConfig>('scoring.json')
}

export function loadTargets(): Target[] {
  const text = fs.readFileSync(path.join(CONFIG_DIR, 'targets.csv'), 'utf8')
  const [header, ...lines] = text.split(/\r?\n/).filter((l) => l.trim())
  const cols = header.split(',').map((c) => c.trim())
  return lines.map((line) => {
    const cells = line.split(',').map((c) => c.trim())
    const row = Object.fromEntries(cols.map((c, i) => [c, cells[i] ?? '']))
    return {
      wave: Number(row.wave),
      city: row.city,
      area: row.area,
      niche: row.niche,
      lang: row.lang || 'en+hi',
      active: /^(yes|y|true|1)$/i.test(row.active ?? 'yes'),
    }
  })
}

export function ensureDirs() {
  for (const d of [DATA_DIR, SCREENSHOT_DIR, LOG_DIR, LEADS_JSON_DIR, WORK_DIR, CACHE_DIR]) fs.mkdirSync(d, { recursive: true })
}
