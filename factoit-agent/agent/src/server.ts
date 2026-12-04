import fs from 'node:fs'
import http from 'node:http'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { DATA_DIR, ensureDirs, loadSettings } from './config.js'
import { emailSubject, finalNudge } from './messages.js'
import { nextDate } from './followups.js'
import { buildWeekly } from './report.js'
import { Store } from './sheet.js'
import { parseIndianPhone } from './phone.js'
import { STATUSES, type Lead } from './types.js'

const here = path.dirname(fileURLToPath(import.meta.url))
const PUBLIC = path.join(here, '..', 'public')

// Every request re-reads leads.xlsx (you may have edited it in Excel) and actions are serialised.
let chain: Promise<unknown> = Promise.resolve()
const serial = <T>(fn: () => Promise<T>) => {
  const p = chain.then(fn, fn)
  chain = p.catch(() => undefined)
  return p
}

function json(res: http.ServerResponse, status: number, body: unknown) {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' })
  res.end(JSON.stringify(body))
}

async function readBody(req: http.IncomingMessage): Promise<Record<string, string>> {
  let raw = ''
  for await (const chunk of req) raw += chunk
  return raw ? JSON.parse(raw) : {}
}

/** Lead plus the ready-to-send text and links for the dashboard. */
function view(lead: Lead) {
  const isFollowup = lead.followup_n > 0
  const s = loadSettings()
  const textFor = (lang: 'en' | 'hi') => {
    if (!isFollowup) return lang === 'en' ? lead.msg_en : lead.msg_hi
    if (lead.followup_n >= s.followups.maxSent) return finalNudge(lead, lang)
    return lang === 'en' ? lead.followup_en : lead.followup_hi
  }
  const phone = parseIndianPhone(lead.phone)
  return {
    ...lead,
    isFollowup,
    finalNudge: isFollowup && lead.followup_n >= s.followups.maxSent,
    waNumber: phone?.mobile ? phone.e164.slice(1) : '',
    telNumber: phone?.e164 ?? '',
    text_en: textFor('en'),
    text_hi: textFor('hi'),
    subject: emailSubject(lead),
    screenshotUrl: lead.screenshot ? `/data/${lead.screenshot}` : '',
  }
}

type Action = 'approve' | 'skip' | 'save' | 'sent' | 'replied' | 'call' | 'won' | 'lost' | 'optout' | 'requeue' | 'note'

async function act(id: string, action: Action, body: Record<string, string>) {
  const store = await Store.open()
  const lead = store.byId(id)
  if (!lead) throw Object.assign(new Error(`Unknown lead ${id}`), { status: 404 })
  const days = loadSettings().followups.days
  const now = new Date().toISOString()
  const edits: Partial<Lead> = {}
  for (const k of ['msg_en', 'msg_hi', 'followup_en', 'followup_hi', 'email', 'owner', 'notes', 'reply'] as const) {
    if (typeof body[k] === 'string' && body[k] !== lead[k]) edits[k] = body[k]
  }

  switch (action) {
    case 'save':
    case 'note':
      store.update(id, edits, Object.keys(edits).length ? 'edited' : undefined, Object.keys(edits).join(', '))
      break
    case 'approve':
      store.update(id, { ...edits, status: 'approved' }, 'approved', lead.followup_n > 0 ? `follow-up ${lead.followup_n}` : '')
      break
    case 'skip':
      // Skipping a follow-up keeps the lead in the sequence (it will close on day 9); skipping a first message ends it.
      if (lead.followup_n > 0) store.update(id, { status: 'sent' }, 'skipped_followup', `follow-up ${lead.followup_n}`)
      else store.update(id, { status: 'skipped' }, 'skipped', body.reason ?? '')
      break
    case 'sent': {
      const first = !lead.sent_at
      const channel = body.channel || lead.channel || 'whatsapp'
      store.update(
        id,
        {
          ...edits,
          status: 'sent',
          channel,
          sent_at: first ? now : lead.sent_at,
          next_followup: nextDate(first ? now : lead.sent_at, days[lead.followup_n] ?? undefined),
        },
        'sent',
        `${channel}${lead.followup_n ? `, follow-up ${lead.followup_n}` : ''}`,
      )
      break
    }
    case 'replied':
    case 'call':
    case 'won':
    case 'lost':
      store.update(id, { ...edits, status: action, next_followup: '' }, action, body.reply ?? '')
      break
    case 'optout':
      store.update(id, { status: 'opted_out', opted_out: 'yes', next_followup: '' }, 'opted_out', body.reply ?? '')
      break
    case 'requeue':
      store.update(id, { status: 'queued' }, 'requeued')
      break
    default:
      throw Object.assign(new Error(`Unknown action ${action}`), { status: 400 })
  }
  buildWeekly(store)
  const saved = await store.save()
  return { lead: view(store.byId(id)!), saved }
}

async function handle(req: http.IncomingMessage, res: http.ServerResponse) {
  const url = new URL(req.url ?? '/', 'http://localhost')

  if (req.method === 'GET' && (url.pathname === '/' || url.pathname === '/index.html')) {
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' })
    return fs.createReadStream(path.join(PUBLIC, 'index.html')).pipe(res)
  }

  if (req.method === 'GET' && url.pathname.startsWith('/data/screenshots/')) {
    const file = path.join(DATA_DIR, 'screenshots', path.basename(decodeURIComponent(url.pathname)))
    if (!fs.existsSync(file)) return json(res, 404, { error: 'not found' })
    res.writeHead(200, { 'content-type': 'image/png', 'cache-control': 'max-age=3600' })
    return fs.createReadStream(file).pipe(res)
  }

  if (req.method === 'GET' && url.pathname === '/api/leads') {
    const store = await serial(() => Store.open())
    const statuses = (url.searchParams.get('status') ?? '').split(',').filter(Boolean)
    const leads = statuses.length ? store.leads.filter((l) => statuses.includes(l.status)) : store.leads
    const counts = Object.fromEntries(STATUSES.map((s) => [s, store.leads.filter((l) => l.status === s).length]))
    const sortScore = (a: Lead, b: Lead) => (Number(b.score) || 0) - (Number(a.score) || 0)
    return json(res, 200, {
      leads: leads.sort(sortScore).map(view),
      counts,
      weekly: buildWeekly(store).slice(-8),
      pendingWrite: fs.existsSync(store.pendingFile),
      settings: { sender: loadSettings().sender },
    })
  }

  const m = url.pathname.match(/^\/api\/leads\/([^/]+)\/(\w+)$/)
  if (req.method === 'POST' && m) {
    const body = await readBody(req)
    const result = await serial(() => act(decodeURIComponent(m[1]), m[2] as Action, body))
    return json(res, 200, result)
  }

  json(res, 404, { error: 'not found' })
}

ensureDirs()
const port = loadSettings().dashboard.port
http
  .createServer((req, res) => {
    // Only this machine can use the dashboard.
    handle(req, res).catch((err) => json(res, (err as { status?: number }).status ?? 500, { error: (err as Error).message }))
  })
  .listen(port, '127.0.0.1', () => {
    console.log(`Approval dashboard: http://localhost:${port}`)
    console.log('Nothing is ever sent automatically. You send each message yourself from WhatsApp or your mail app.')
  })
