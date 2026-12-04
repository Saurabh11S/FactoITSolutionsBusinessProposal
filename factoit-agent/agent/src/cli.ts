import { BlockedError, humanDelay, openBrowser } from './browser.js'
import { ensureDirs, loadScoring, loadSettings, loadTargets } from './config.js'
import { deployPreviews } from './deploy.js'
import { enrichLead } from './enrich.js'
import { applyWork, prepareWork } from './work.js'
import { findForTarget, refreshLead } from './find.js'
import { processFollowups } from './followups.js'
import { printReport, buildWeekly } from './report.js'
import { scoreLead } from './score.js'
import { Store } from './sheet.js'
import type { Lead } from './types.js'

const HELP = `FactoIT agent

Usage: npm run agent -- <command> [more commands] [options]

Commands (run in the order given):
  find        Search Google Maps in the local browser for active rows in config/targets.csv
  refresh     Re-read Google listings of existing leads (rating, hours, review text)
  score       Score 'found' leads; low scores become 'dropped'
  enrich      Read each passing lead's own website (text, emails, social links)
  prepare     Write data/work/<id>.json for each enriched lead, for Claude to write the preview and messages
  apply       Import Claude's data/work/<id>.out.json files: preview data file + messages into leads.xlsx
  deploy      Push each built preview to the proposal repo (businesses/<name>, branch preview),
              remove expired ones, and queue leads whose preview address is live
  followups   Re-queue follow-ups due on day 2 and 5, close leads at day 9
  report      Rebuild the Weekly sheet and print a summary
  daily       find → score → enrich → prepare → followups → report   (no writing; Claude does that part)
  list        Print leads (use --status queued to filter)

Writing (preview copy, messages) is done by Claude in Claude Code: type /factoit-run. No API key is used.

Options:
  --limit N        Max leads to process per step (find: listings per search)
  --area NAME      Only this area from targets.csv (works even if the row is inactive)
  --city NAME      Only this city
  --id L0001       Only this lead (score/enrich/prepare)
  --status S       Filter for list
  --dry-run        deploy: show what would happen without deploying
`

interface Opts {
  limit?: number
  area?: string
  city?: string
  id?: string
  status?: string
  dryRun?: boolean
}

function parseArgs(argv: string[]) {
  const cmds: string[] = []
  const opts: Opts = {}
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    if (a === '--limit') opts.limit = Number(argv[++i])
    else if (a === '--area') opts.area = argv[++i]
    else if (a === '--city') opts.city = argv[++i]
    else if (a === '--id') opts.id = argv[++i]
    else if (a === '--status') opts.status = argv[++i]
    else if (a === '--dry-run') opts.dryRun = true
    else if (a === '-h' || a === '--help') cmds.push('help')
    else cmds.push(a)
  }
  return { cmds, opts }
}

const pick = (leads: Lead[], opts: Opts, cap?: number) => {
  let out = opts.id ? leads.filter((l) => l.id === opts.id) : leads
  if (opts.area) out = out.filter((l) => l.area.toLowerCase() === opts.area!.toLowerCase())
  if (opts.city) out = out.filter((l) => l.city.toLowerCase() === opts.city!.toLowerCase())
  const n = opts.limit ?? cap
  return n ? out.slice(0, n) : out
}

async function withBrowser<T>(fn: (page: import('playwright-core').Page) => Promise<T>): Promise<T> {
  const b = await openBrowser()
  try {
    return await fn(b.page)
  } finally {
    await b.close()
  }
}

/** Runs one lead step and saves after each lead, so a crash never loses finished work. */
async function eachLead(store: Store, leads: Lead[], label: string, fn: (lead: Lead) => Promise<void>) {
  let ok = 0
  for (const lead of leads) {
    try {
      console.log(`  ${label}: ${lead.id} ${lead.name}`)
      await fn(lead)
      ok++
    } catch (err) {
      if (err instanceof BlockedError) throw err
      console.error(`    failed: ${(err as Error).message}`)
      store.record(lead.id, `${label}_error`, (err as Error).message.slice(0, 500))
    }
    await store.save()
  }
  console.log(`${label}: ${ok}/${leads.length} done.`)
}

const steps: Record<string, (store: Store, opts: Opts) => Promise<void>> = {
  async find(store, opts) {
    const targets = loadTargets().filter((t) =>
      opts.area || opts.city
        ? (!opts.area || t.area.toLowerCase() === opts.area.toLowerCase()) && (!opts.city || t.city.toLowerCase() === opts.city.toLowerCase())
        : t.active,
    )
    if (!targets.length) {
      console.log('No matching targets. Set active=yes in config/targets.csv or pass --area.')
      return
    }
    await withBrowser(async (page) => {
      for (const t of targets) {
        const n = await findForTarget(page, store, t, { limit: opts.limit })
        await store.save()
        console.log(`find: ${n} new lead(s) in ${t.area}, ${t.city}.`)
      }
    })
  },

  async refresh(store, opts) {
    const leads = pick(store.leads.filter((l) => !['dropped', 'opted_out', 'lost', 'closed'].includes(l.status)), opts)
    if (!leads.length) return void console.log('refresh: nothing to do.')
    await withBrowser(async (page) => {
      await eachLead(store, leads, 'refresh', async (lead) => {
        await refreshLead(page, store, lead)
        await humanDelay()
      })
    })
  },

  async score(store, opts) {
    const cfg = loadScoring()
    const leads = pick(store.withStatus('found'), opts)
    for (const lead of leads) {
      const r = scoreLead(lead, cfg)
      store.update(lead.id, { score: r.score, score_reasons: r.reasons.join('; '), status: r.pass ? 'scored' : 'dropped' }, r.pass ? 'scored' : 'dropped', `${r.score}: ${r.reasons.join('; ')}`)
      console.log(`  ${r.pass ? 'PASS' : 'drop'} ${String(r.score).padStart(3)}  ${lead.name}  (${r.reasons.join('; ')})`)
    }
    await store.save()
    console.log(`score: ${leads.length} lead(s) scored.`)
  },

  async enrich(store, opts) {
    const leads = pick(store.withStatus('scored'), opts, loadSettings().build.dailyBuildCap)
    if (!leads.length) return void console.log('enrich: nothing to do.')
    await withBrowser((page) => eachLead(store, leads, 'enrich', (lead) => enrichLead(page, store, lead)))
  },

  async prepare(store, opts) {
    const leads = pick(store.withStatus('enriched'), opts, loadSettings().build.dailyBuildCap)
    const ids = prepareWork(store, leads)
    await store.save()
    console.log(ids.length ? `prepare: ${ids.length} work file(s) in data/work: ${ids.join(', ')}` : 'prepare: nothing to do.')
  },

  async apply(store) {
    const r = applyWork(store)
    await store.save()
    for (const f of r.failed) console.log(`  NOT applied ${f.id}:\n    - ${f.problems.join('\n    - ')}`)
    console.log(
      `apply: ${r.applied.length} built${r.applied.length ? ` (${r.applied.join(', ')})` : ''}, ` +
        `${r.skipped.length} skipped${r.skipped.length ? ` (${r.skipped.join(', ')})` : ''}, ${r.failed.length} need fixing.`,
    )
    if (r.failed.length) process.exitCode = 1
  },

  async deploy(store, opts) {
    const ok = await deployPreviews(store, { dryRun: opts.dryRun, id: opts.id })
    await store.save()
    if (!ok) process.exitCode = 1
  },

  async followups(store) {
    const changed = processFollowups(store)
    await store.save()
    console.log(`followups: ${changed.length} lead(s) updated.`)
  },

  async report(store) {
    printReport(store)
    await store.save()
  },

  async list(store, opts) {
    const leads = opts.status ? store.leads.filter((l) => l.status === opts.status) : store.leads
    console.table(
      pick(leads, opts).map((l) => ({ id: l.id, name: l.name.slice(0, 34), status: l.status, score: l.score, rating: l.rating, reviews: l.reviews, phone: l.phone, site: l.website ? 'yes' : '' })),
    )
  },
}

async function main() {
  const { cmds, opts } = parseArgs(process.argv.slice(2))
  if (!cmds.length || cmds.includes('help')) return void console.log(HELP)
  ensureDirs()

  const plan = cmds.flatMap((c) => (c === 'daily' ? ['find', 'score', 'enrich', 'prepare', 'followups', 'report'] : [c]))
  const unknown = plan.filter((c) => !steps[c])
  if (unknown.length) {
    console.error(`Unknown command(s): ${unknown.join(', ')}\n\n${HELP}`)
    process.exitCode = 1
    return
  }

  const store = await Store.open()
  for (const cmd of plan) {
    console.log(`\n=== ${cmd} ===`)
    try {
      await steps[cmd](store, opts)
    } catch (err) {
      await store.save()
      if (err instanceof BlockedError) {
        console.error(err.message)
        store.record('-', 'blocked', err.message)
        await store.save()
        // Discovery is blocked, but the later steps can still run on leads already found.
        if (cmd === 'find' || cmd === 'enrich') continue
      }
      throw err
    }
  }
  buildWeekly(store)
  await store.save()
}

main().catch((err) => {
  console.error(err)
  process.exitCode = 1
})
