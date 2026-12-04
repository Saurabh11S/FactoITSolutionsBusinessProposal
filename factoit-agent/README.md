# FactoIT client acquisition agent

Finds local businesses (coaching centres first), scores how likely they are to pay for a website, builds a personalised preview site for each, drafts a short Hindi/English message, and waits for your approval. **Nothing is ever sent automatically.** You send every message yourself from WhatsApp or your mail app.

- **No API key, no database.** The writing (preview copy, messages) is done by Claude in Claude Code when you trigger a run. Everything is stored in one Excel workbook, `data/leads.xlsx` (sheets: Leads, Log, Weekly).
- **Lead source:** Google Maps, read in your own Chrome on this PC (visible window, human pace, low daily cap).
- **Previews:** pushed to the `preview` branch of `Saurabh11S/FactoITSolutionsBusinessProposal` (local clone set in `config/settings.json` → `previews.repoPath`), one folder per business: `businesses/<name>`. Each gets its own Vercel project with the same name and is served at `https://<name>-git-preview-contactfactoit-7683s-projects.vercel.app`.
- **Approvals:** a local page at http://localhost:4317.

## How to run it

In Claude Code, in this folder, type:

```
/factoit-run                     # find new leads in active areas, then build everything
/factoit-run Vaishali --limit 10 # a specific area
/factoit-run skip-find           # only process leads already found
```

Claude runs the agent, reads each lead's work file, writes the preview and messages, checks them, deploys, and starts the dashboard. Then open http://localhost:4317: read the card, edit if needed, **Approve**, tap **Open in WhatsApp** (check the number has a WhatsApp profile), send it yourself, then **Mark sent**. Mark replies, calls, wins and opt-outs on the Sent and Replies tabs. Notes from Claude (e.g. "weak prospect") appear in yellow on the card.

**One step per new business, in the Vercel dashboard** (the same as for Papa Ki Rasoi): Add New > Project > import `FactoITSolutionsBusinessProposal`, name it exactly as `deploy` prints (e.g. `vidya-academy`), set Root Directory to `businesses/<name>`, deploy, then Settings > Deployment Protection > Vercel Authentication: **Disabled**. After that, every push updates it automatically, and the next `deploy` moves the lead into the approval queue.

## What runs where

| Step | Who | Command |
|---|---|---|
| Find on Google Maps | agent | `npm run agent -- find` |
| Re-read listings | agent | `npm run agent -- refresh` |
| Score | agent | `npm run agent -- score` |
| Read the lead's website | agent | `npm run agent -- enrich` |
| Make work files | agent | `npm run agent -- prepare` → `data/work/<id>.json` |
| Write preview + messages | **Claude** | writes `data/work/<id>.out.json` (rules in `.claude/skills/factoit-run/SKILL.md`) |
| Check and import | agent | `npm run agent -- apply` |
| Publish previews (git push to `preview`) | agent | `npm run agent -- deploy` |
| Follow-ups, report | agent | `npm run agent -- followups report` |
| Approve and send | **you** | `npm run dashboard` |

`npm run agent -- daily` runs every agent step that needs no writing (find → score → enrich → prepare → followups → report). It can run unattended each morning with `powershell -ExecutionPolicy Bypass -File scripts\register-task.ps1 -Time 09:00`; then `/factoit-run skip-find` finishes the day's leads.

Options: `--limit N`, `--area Indirapuram`, `--city Jaipur`, `--id L0001`, `--dry-run`.

## Adding a city or niche

Add a line to `config/targets.csv` (`wave,city,area,niche,lang,active`) with `active` = `yes`.

## Rules the agent follows

- One first message, at most two follow-ups (day 2 and 5), then the lead is closed on day 9. An opt-out is permanent.
- Previews use only public facts. Reviews are paraphrased, never quoted. Empty sections are hidden rather than invented. `apply` rejects messages without the preview link, the STOP opt-out line or the signature.
- Every preview carries the "concept preview, not the official website" banner and is `noindex`. Previews expire after 14 days.
- Google Maps is read slowly with a daily cap. Automated use of Google Maps is against Google's terms, so keep volumes low. If a captcha appears, discovery stops and the other steps continue.
- If `leads.xlsx` is open in Excel, changes go to `data/leads.pending.json` and are merged on the next run.

## Development

```powershell
npm test               # unit tests
npm run typecheck
npm run template:dev   # previews at http://localhost:5173/<slug>
```
