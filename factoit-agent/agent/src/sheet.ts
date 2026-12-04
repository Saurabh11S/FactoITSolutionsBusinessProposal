import fs from 'node:fs'
import path from 'node:path'
import ExcelJS from 'exceljs'
import { DATA_DIR } from './config.js'
import { LEAD_COLUMNS, coerceLead, type Lead, type LogEntry, type Status } from './types.js'

const MAX_CELL = 32000 // Excel's hard limit is 32767 characters per cell

export interface WeeklyRow {
  week: string
  found: number
  scored: number
  dropped: number
  built: number
  sent: number
  replies: number
  calls: number
  won: number
  opted_out: number
}

export interface DroppedRow {
  id: string
  name: string
  area: string
  city: string
  phone: string
  maps_url: string
  reason: string
  dropped_at: string
}

const DROPPED_COLUMNS: (keyof DroppedRow)[] = ['id', 'name', 'area', 'city', 'phone', 'reason', 'maps_url', 'dropped_at']

const WEEKLY_COLUMNS: (keyof WeeklyRow)[] = [
  'week',
  'found',
  'scored',
  'dropped',
  'built',
  'sent',
  'replies',
  'calls',
  'won',
  'opted_out',
]

const WIDTHS: Partial<Record<keyof Lead, number>> = {
  id: 10,
  name: 32,
  status: 11,
  score: 7,
  score_reasons: 40,
  address: 40,
  maps_url: 30,
  review_snippets: 40,
  msg_en: 50,
  msg_hi: 50,
  notes: 30,
}

/**
 * The Excel workbook is the agent's only storage.
 * Sheets: Leads (one row per business), Log (append-only approvals/actions log), Weekly (report).
 * If Excel has the file open (Windows lock), changes go to leads.pending.json and are merged on the next load.
 */
export class Store {
  leads: Lead[] = []
  /** Leads that were dropped: kept only so the same business is never found and pitched again. */
  dropped: DroppedRow[] = []
  log: LogEntry[] = []
  weekly: WeeklyRow[] = []
  readonly file: string
  readonly pendingFile: string

  constructor(file = process.env.FACTOIT_LEADS_FILE || path.join(DATA_DIR, 'leads.xlsx')) {
    this.file = file
    this.pendingFile = file.replace(/\.xlsx$/, '.pending.json')
  }

  static async open(file?: string): Promise<Store> {
    const s = new Store(file)
    await s.load()
    return s
  }

  async load() {
    this.leads = []
    this.dropped = []
    this.log = []
    this.weekly = []
    if (fs.existsSync(this.file)) {
      const wb = new ExcelJS.Workbook()
      await wb.xlsx.readFile(this.file)
      this.leads = readRows(wb.getWorksheet('Leads')).map(coerceLead)
      this.dropped = readRows(wb.getWorksheet('Dropped')).map(
        (r) => Object.fromEntries(DROPPED_COLUMNS.map((c) => [c, str(r[c])])) as unknown as DroppedRow,
      )
      this.log = readRows(wb.getWorksheet('Log')).map((r) => ({
        timestamp: str(r.timestamp),
        lead_id: str(r.lead_id),
        action: str(r.action),
        detail: str(r.detail),
      }))
      this.weekly = readRows(wb.getWorksheet('Weekly')).map(
        (r) => Object.fromEntries(WEEKLY_COLUMNS.map((c) => [c, c === 'week' ? str(r[c]) : Number(r[c]) || 0])) as unknown as WeeklyRow,
      )
    }
    // A pending snapshot is always newer than the workbook it failed to overwrite.
    if (fs.existsSync(this.pendingFile)) {
      const p = JSON.parse(fs.readFileSync(this.pendingFile, 'utf8'))
      this.leads = (p.leads as Record<string, unknown>[]).map(coerceLead)
      this.dropped = p.dropped ?? this.dropped
      this.log = p.log
      this.weekly = p.weekly ?? this.weekly
      console.warn(`Loaded unsaved changes from ${path.basename(this.pendingFile)}.`)
    }
  }

  /** Returns true when written to the .xlsx, false when Excel held the file and a pending snapshot was written. */
  async save(): Promise<boolean> {
    this.archiveDropped()
    fs.mkdirSync(path.dirname(this.file), { recursive: true })
    const wb = new ExcelJS.Workbook()
    wb.creator = 'FactoIT agent'

    const leadsWs = wb.addWorksheet('Leads', { views: [{ state: 'frozen', xSplit: 3, ySplit: 1 }] })
    leadsWs.columns = LEAD_COLUMNS.map((c) => ({ header: c, key: c, width: WIDTHS[c] ?? 16 }))
    for (const lead of this.leads) leadsWs.addRow(clip(lead as unknown as Record<string, unknown>))
    styleHeader(leadsWs, LEAD_COLUMNS.length)

    const dropWs = wb.addWorksheet('Dropped', { views: [{ state: 'frozen', ySplit: 1 }] })
    dropWs.columns = DROPPED_COLUMNS.map((c) => ({ header: c, key: c, width: c === 'reason' ? 70 : c === 'name' ? 36 : 16 }))
    for (const d of this.dropped) dropWs.addRow(clip(d as unknown as Record<string, unknown>))
    styleHeader(dropWs, DROPPED_COLUMNS.length)

    const logWs = wb.addWorksheet('Log', { views: [{ state: 'frozen', ySplit: 1 }] })
    logWs.columns = [
      { header: 'timestamp', key: 'timestamp', width: 22 },
      { header: 'lead_id', key: 'lead_id', width: 12 },
      { header: 'action', key: 'action', width: 16 },
      { header: 'detail', key: 'detail', width: 80 },
    ]
    for (const e of this.log) logWs.addRow(clip(e as unknown as Record<string, unknown>))
    styleHeader(logWs, 4)

    const wkWs = wb.addWorksheet('Weekly', { views: [{ state: 'frozen', ySplit: 1 }] })
    wkWs.columns = WEEKLY_COLUMNS.map((c) => ({ header: c, key: c, width: c === 'week' ? 14 : 10 }))
    for (const w of this.weekly) wkWs.addRow(w)
    styleHeader(wkWs, WEEKLY_COLUMNS.length)

    const tmp = this.file.replace(/\.xlsx$/, `.tmp-${process.pid}.xlsx`)
    await wb.xlsx.writeFile(tmp)
    try {
      fs.renameSync(tmp, this.file)
    } catch (err) {
      fs.rmSync(tmp, { force: true })
      if (isLockError(err)) {
        fs.writeFileSync(this.pendingFile, JSON.stringify({ leads: this.leads, dropped: this.dropped, log: this.log, weekly: this.weekly }, null, 2))
        console.warn(
          `leads.xlsx is open in Excel, so changes were saved to ${path.basename(this.pendingFile)}. ` +
            'Close Excel and they will be merged on the next run.',
        )
        return false
      }
      throw err
    }
    fs.rmSync(this.pendingFile, { force: true })
    return true
  }

  byId(id: string) {
    return this.leads.find((l) => l.id === id)
  }

  hasMapsUrl(url: string) {
    const key = mapsKey(url)
    return [...this.leads, ...this.dropped].some((l) => mapsKey(l.maps_url) === key)
  }

  /**
   * Moves dropped leads out of the Leads sheet into the short Dropped sheet, and deletes their
   * screenshot, cached website text, work files and preview. Only name, link and reason are kept.
   */
  archiveDropped() {
    const gone = this.leads.filter((l) => l.status === 'dropped')
    if (!gone.length) return
    for (const l of gone) {
      const reason =
        l.notes.match(/Claude: (.*)$/)?.[1] ||
        (l.site_audit.startsWith('good website') ? `Already has a good website (${l.site_audit})` : '') ||
        l.score_reasons ||
        'dropped'
      this.dropped.push({ id: l.id, name: l.name, area: l.area, city: l.city, phone: l.phone, maps_url: l.maps_url, reason, dropped_at: new Date().toISOString() })
      const files = [
        l.screenshot && path.join(DATA_DIR, l.screenshot),
        path.join(DATA_DIR, 'cache', `${l.id}.json`),
        path.join(DATA_DIR, 'work', `${l.id}.json`),
        path.join(DATA_DIR, 'work', `${l.id}.out.json`),
        path.join(DATA_DIR, 'work', 'done', `${l.id}.json`),
        path.join(DATA_DIR, 'work', 'done', `${l.id}.out.json`),
        l.slug && path.join(DATA_DIR, '..', 'template', 'src', 'leads', `${l.slug}.json`),
      ].filter(Boolean) as string[]
      for (const f of files) fs.rmSync(f, { force: true })
    }
    this.leads = this.leads.filter((l) => l.status !== 'dropped')
  }

  nextId(): string {
    const max = [...this.leads, ...this.dropped].reduce((m, l) => Math.max(m, Number(l.id.replace(/\D/g, '')) || 0), 0)
    return `L${String(max + 1).padStart(4, '0')}`
  }

  uniqueSlug(base: string): string {
    const taken = new Set(this.leads.map((l) => l.slug))
    let slug = base || 'lead'
    let n = 2
    while (taken.has(slug)) slug = `${base}-${n++}`
    return slug
  }

  add(lead: Lead) {
    this.leads.push(lead)
    this.record(lead.id, 'found', `${lead.name} (${lead.area}, ${lead.city})`)
  }

  update(id: string, patch: Partial<Lead>, action?: string, detail = '') {
    const lead = this.byId(id)
    if (!lead) throw new Error(`Unknown lead ${id}`)
    Object.assign(lead, patch, { updated_at: new Date().toISOString() })
    if (action) this.record(id, action, detail)
    return lead
  }

  setStatus(id: string, status: Status, detail = '') {
    return this.update(id, { status }, status, detail)
  }

  record(lead_id: string, action: string, detail = '') {
    this.log.push({ timestamp: new Date().toISOString(), lead_id, action, detail })
  }

  withStatus(...statuses: Status[]) {
    return this.leads.filter((l) => statuses.includes(l.status))
  }
}

/** Google Maps URLs carry tracking params; the place path is the stable identity. */
export function mapsKey(url: string): string {
  if (!url) return ''
  const m = url.match(/!1s(0x[0-9a-f]+:0x[0-9a-f]+)/i) || url.match(/\/place\/([^/]+)/)
  return (m ? m[1] : url.split('?')[0]).toLowerCase()
}

export function slugify(name: string): string {
  return name
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^\w\s-]/g, ' ')
    .replace(/[\s_]+/g, '-')
    .replace(/-+/g, '-')
    .slice(0, 48)
    .replace(/^-+|-+$/g, '')
}

function readRows(ws: ExcelJS.Worksheet | undefined): Record<string, unknown>[] {
  if (!ws) return []
  const header = (ws.getRow(1).values as unknown[]).slice(1).map((v) => str(v))
  const rows: Record<string, unknown>[] = []
  ws.eachRow((row, n) => {
    if (n === 1) return
    const values = (row.values as unknown[]).slice(1)
    const obj: Record<string, unknown> = {}
    header.forEach((h, i) => {
      if (h) obj[h] = cellValue(values[i])
    })
    rows.push(obj)
  })
  return rows
}

function cellValue(v: unknown): unknown {
  if (v === null || v === undefined) return ''
  if (v instanceof Date) return v.toISOString()
  if (typeof v === 'object') {
    const o = v as Record<string, unknown>
    if ('text' in o) return o.text // hyperlink cells
    if ('result' in o) return o.result // formula cells
    if ('richText' in o) return (o.richText as { text: string }[]).map((t) => t.text).join('')
  }
  return v
}

function str(v: unknown): string {
  const c = cellValue(v)
  return c === '' ? '' : String(c)
}

function clip(obj: Record<string, unknown>) {
  const out: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(obj)) out[k] = typeof v === 'string' && v.length > MAX_CELL ? v.slice(0, MAX_CELL) : v
  return out
}

function styleHeader(ws: ExcelJS.Worksheet, cols: number) {
  const row = ws.getRow(1)
  row.font = { bold: true, color: { argb: 'FFFFFFFF' } }
  row.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1F3A5F' } }
  ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: cols } }
}

function isLockError(err: unknown) {
  const code = (err as NodeJS.ErrnoException)?.code
  return code === 'EBUSY' || code === 'EPERM' || code === 'EACCES'
}
