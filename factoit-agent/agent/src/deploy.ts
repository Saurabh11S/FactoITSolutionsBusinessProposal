/**
 * Publishes previews through the proposal repo (Saurabh11S/FactoITSolutionsBusinessProposal):
 * each business becomes businesses/<project>/ (template + that lead's data only), committed and
 * pushed to the `preview` branch. Vercel then serves it at
 *   https://<project>-git-preview-<scope>.vercel.app
 * once a Vercel project named <project> exists with Root Directory businesses/<project>.
 */
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { LEADS_JSON_DIR, TEMPLATE_DIR, loadSettings } from './config.js'
import { previewUrl, projectName } from './previews.js'
import type { Store } from './sheet.js'
import type { Lead } from './types.js'

const KEEP_WARM = new Set(['replied', 'call', 'won'])
const TEMPLATE_FILES = ['index.html', 'vite.config.js', 'vercel.json', 'src/main.jsx', 'src/App.jsx', 'src/i18n.js', 'src/styles.css', 'src/components']

function git(repo: string, args: string[]) {
  const r = spawnSync('git', args, { cwd: repo, encoding: 'utf8' })
  return { ok: r.status === 0, out: `${r.stdout ?? ''}${r.stderr ?? ''}`.trim() }
}

/** Writes businesses/<project>/ for one lead. Returns the folder (relative to the repo). */
export function exportLead(lead: Lead, repo: string): string {
  const project = projectName(lead)
  const rel = `businesses/${project}`
  const dir = path.join(repo, rel)
  const data = path.join(LEADS_JSON_DIR, `${lead.slug}.json`)
  if (!fs.existsSync(data)) throw new Error(`No preview data for ${lead.id} (template/src/leads/${lead.slug}.json). Run apply first.`)

  // Never overwrite a folder that belongs to a different business (e.g. papa-ki-rasoi).
  const marker = path.join(dir, '.factoit-lead')
  if (fs.existsSync(dir) && (!fs.existsSync(marker) || fs.readFileSync(marker, 'utf8').trim() !== lead.id)) {
    throw new Error(`${rel} already exists for another business. Rename the lead or remove that folder.`)
  }

  fs.rmSync(path.join(dir, 'src'), { recursive: true, force: true })
  for (const f of TEMPLATE_FILES) fs.cpSync(path.join(TEMPLATE_DIR, f), path.join(dir, f), { recursive: true })
  fs.mkdirSync(path.join(dir, 'src', 'leads'), { recursive: true })
  fs.copyFileSync(data, path.join(dir, 'src', 'leads', `${lead.slug}.json`))

  const pkg = JSON.parse(fs.readFileSync(path.join(TEMPLATE_DIR, 'package.json'), 'utf8'))
  pkg.name = `${project}-preview`
  pkg.description = `Concept preview website for ${lead.name}, ${lead.area}, ${lead.city}`
  fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify(pkg, null, 2) + '\n')
  fs.writeFileSync(marker, lead.id + '\n')

  // Outreach text stays local: proposal.md is in the repo's .gitignore.
  fs.writeFileSync(
    path.join(dir, 'proposal.md'),
    [
      `# Proposal: ${lead.name}`,
      '',
      `**Preview:** ${previewUrl(lead)}`,
      `**Phone:** ${lead.phone}  |  **WhatsApp check:** ${lead.whatsapp_link || '-'}`,
      `**Score:** ${lead.score} (${lead.score_reasons})`,
      '',
      '## Message (Hindi)',
      '',
      lead.msg_hi,
      '',
      '## Message (English)',
      '',
      lead.msg_en,
      '',
      '## Follow-up (day 2, only if no reply)',
      '',
      lead.followup_hi,
      '',
      lead.followup_en,
      '',
    ].join('\n'),
  )
  return rel
}

/** Pushes built previews to the proposal repo, removes expired ones, and queues leads whose preview is live. */
export async function deployPreviews(store: Store, opts: { dryRun?: boolean; id?: string } = {}) {
  const s = loadSettings().previews
  const repo = s.repoPath
  if (!fs.existsSync(path.join(repo, '.git'))) {
    console.error(`Proposal repo not found at ${repo} (settings.previews.repoPath).`)
    return false
  }
  const today = new Date().toISOString().slice(0, 10)

  // Point every lead's links at its per-business address (also fixes leads drafted under older settings).
  for (const lead of store.leads) {
    if (!lead.preview_url || !['built', 'queued', 'approved'].includes(lead.status)) continue
    const url = previewUrl(lead)
    if (lead.preview_url === url) continue
    const fix = (t: string) => t.split(lead.preview_url).join(url)
    store.update(
      lead.id,
      { preview_url: url, msg_en: fix(lead.msg_en), msg_hi: fix(lead.msg_hi), followup_en: fix(lead.followup_en), followup_hi: fix(lead.followup_hi) },
      'relinked',
      url,
    )
  }

  const toPublish = store.withStatus('built').filter((l) => (!opts.id || l.id === opts.id) && l.msg_en)
  const expired = store.leads.filter((l) => l.preview_expires && l.preview_expires < today && !KEEP_WARM.has(l.status) && fs.existsSync(path.join(repo, 'businesses', projectName(l), '.factoit-lead')))

  if (!toPublish.length && !expired.length) {
    console.log('deploy: nothing new to publish.')
  } else {
    if (opts.dryRun) {
      for (const l of toPublish) console.log(`  would publish ${l.name} → businesses/${projectName(l)} → ${previewUrl(l)}`)
      for (const l of expired) console.log(`  would remove expired businesses/${projectName(l)}`)
      return true
    }

    const st = git(repo, ['status', '--porcelain'])
    if (st.out) {
      console.error(`The proposal repo has uncommitted changes; commit or discard them first:\n${st.out}`)
      return false
    }
    const co = git(repo, ['checkout', s.branch])
    if (!co.ok) {
      console.error(co.out)
      return false
    }
    const pull = git(repo, ['pull', '--ff-only', 'origin', s.branch])
    if (!pull.ok) console.warn(`  git pull failed (continuing with local branch): ${pull.out.split('\n')[0]}`)

    const names: string[] = []
    for (const l of toPublish) {
      try {
        const rel = exportLead(l, repo)
        git(repo, ['add', '--', rel])
        names.push(l.name)
        console.log(`  + ${rel}`)
      } catch (err) {
        console.error(`  ${l.id}: ${(err as Error).message}`)
      }
    }
    for (const l of expired) {
      const rel = `businesses/${projectName(l)}`
      git(repo, ['rm', '-r', '-q', '--', rel])
      fs.rmSync(path.join(repo, rel), { recursive: true, force: true })
      store.record(l.id, 'preview_expired', rel)
      console.log(`  - ${rel} (expired)`)
    }

    if (git(repo, ['diff', '--cached', '--quiet']).ok) {
      console.log('deploy: previews already up to date in the repo.')
    } else {
      const msg = [names.length && `Add previews: ${names.join(', ')}`, expired.length && `Remove ${expired.length} expired`].filter(Boolean).join('; ')
      const commit = git(repo, ['commit', '-q', '-m', msg, '-m', 'Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>'])
      if (!commit.ok) {
        console.error(commit.out)
        return false
      }
      const push = git(repo, ['push', '-q', 'origin', s.branch])
      if (!push.ok) {
        console.error(`git push failed:\n${push.out}`)
        return false
      }
      console.log(`deploy: pushed to ${s.branch}: ${msg}`)
      store.record('-', 'deploy', msg)
      // Keep main in step (fast-forward only), so Vercel's new-project folder picker, which reads main, lists new businesses.
      const main = git(repo, ['push', '-q', 'origin', `${s.branch}:main`])
      if (!main.ok) console.warn(`  main was not updated (it has its own commits?): ${main.out.split('\n')[0]}`)
    }
  }

  // A lead enters the approval queue only once its preview address actually loads.
  const pending = store.withStatus('built').filter((l) => (!opts.id || l.id === opts.id) && l.msg_en && fs.existsSync(path.join(repo, 'businesses', projectName(l), '.factoit-lead')))
  for (const l of pending) {
    const url = previewUrl(l)
    const status = await probe(url)
    if (status === 200) {
      store.setStatus(l.id, 'queued', `preview live: ${url}`)
      console.log(`  LIVE   ${l.name}: ${url}`)
    } else {
      console.log(`  WAIT   ${l.name}: ${url} (${status === 401 || status === 403 ? 'protected: turn off Vercel Authentication' : status === 404 ? 'not deployed yet' : `HTTP ${status}`})`)
      if (status === 404 || status === 0) {
        console.log(
          `         One-time: in Vercel, Add New > Project > import FactoITSolutionsBusinessProposal, name it "${projectName(l)}",\n` +
            `         Root Directory "businesses/${projectName(l)}", then Settings > Deployment Protection > Vercel Authentication: Disabled.`,
        )
      }
    }
  }
  return true
}

async function probe(url: string): Promise<number> {
  try {
    const r = await fetch(url, { method: 'GET', redirect: 'manual', signal: AbortSignal.timeout(15000) })
    return r.status
  } catch {
    return 0
  }
}
