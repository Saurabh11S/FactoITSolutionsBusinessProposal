---
name: factoit-run
description: Run the FactoIT client acquisition pipeline end to end, by hand. Finds coaching-centre leads on Google Maps, scores them, reads their websites, then Claude writes each lead's preview website copy (English + Hindi) and outreach messages, imports them, deploys previews and queues them for approval. Use when the user says "run the agent", "find leads", "/factoit-run", or asks to build previews or draft messages for leads. Optional args: an area (e.g. "Indirapuram"), "--limit N", or "skip-find".
---

# FactoIT run

You (Claude) are the writer in this pipeline. The Node agent does the mechanical work; no API key exists or is needed. Work from the project root `factoit-agent/`.

## 1. Settings check (first run only)

Read `config/settings.json`. If `sender.name` is still `[Your name]`, ask the user once for the name to sign messages with and write it there. Do not ask about anything else.

## 2. Mechanical steps

Run (pass the user's area / limit if given; leave out `find` if they said skip-find or only want to process existing leads):

```
npm run agent -- find score enrich prepare --area <Area> --limit <N>
```

`find` opens a visible Chrome window on Google Maps; that is expected. If it reports a captcha, tell the user and continue with the other steps.
Then run `npm run agent -- followups` too.

`prepare` writes one work file per lead: `data/work/<id>.json`. If it prints "nothing to do", skip to step 5.

## 3. Write each lead (this is your job)

For every `data/work/<id>.json` (not `.out.json`, not in `done/`): read it, then write `output_file` (that is `data/work/<id>.out.json`).

### First decide: pitch or skip

Never offer a website to a business that already has a good one.

- `business.website_kind` is `none` or `weak` (no site, or only a Facebook / Justdial / business.site page): **pitch** a new website.
- `website_kind` is `ok` (they have their own site): the agent already dropped sites with no gaps. Look at `website_check.gaps` and read `own_website_pages`. Pitch only if a parent would clearly notice the difference: for example not mobile-friendly, not secure, no WhatsApp or demo booking, outdated, very slow, or key information (courses, timings, fees) missing or hard to find. Missing Hindi or tap-to-call alone is **not** enough.
- If the existing site already offers what our preview offers, or you cannot name at least 2 concrete improvements, **skip**:

```json
{ "decision": "skip", "reason": "Already has a modern, mobile-friendly site with fees, mentor model and online booking; nothing clear to improve." }
```

`apply` drops a skipped lead with your reason (shown in the dashboard and the Log sheet) and removes any old preview.

### Pitch output

```json
{
  "decision": "pitch",
  "improvements": [],
  "facts": { "owner": "", "email": "", "branches": 0, "courses": [], "batches": [], "fees": [] },
  "preview": { "nameHi": "", "en": { CONTENT }, "hi": { CONTENT } },
  "messages": { "msg_en": "", "msg_hi": "", "followup_en": "", "followup_hi": "" },
  "note": ""
}
```

`improvements` is required (2 or more) when the lead already has its own website: short, concrete, checkable points taken from `website_check.gaps` and the pages, e.g. "Works properly on phones (current site does not fit the screen)", "One-tap WhatsApp demo booking (current site has none)". Leave it empty for leads with no website.

`note` (optional) is a remark for the person approving, shown in the dashboard, e.g. "Already has a detailed modern website with fees and booking; low chance, consider skipping." Use it whenever the lead looks weak or something needs checking.

CONTENT is the same shape as `en` in `template/src/leads/sample-coaching.json` (read it once for reference): `hero {kicker,title,titleAccent,lead}`, `marquee[]`, `highlights[{title,text}]` (exactly 4), `courses[{name,detail}]`, `batches[{name,timing}]`, `faculty[{name,role}]`, `results[{text,source}]`, `fees[{item,amount,note}]`, `reviewThemes[]`, `reviewCards[{tag,text}]`, `faq[{q,a}]`, `demoMessage`, `beforeAfter {today[3], withSite[3]}`.

`facts` come only from `own_website_pages`: owner name if clearly stated, a contact email, number of branches stated (0 if none), and short strings for courses, batches ("Morning 7–9 AM"), fees ("Class 10: ₹2,500/month").

### Honesty rules (most important)

- Use only the facts in the work file: the Google listing (`business`), `public_review_text`, and `own_website_pages`.
- Never invent courses, timings, fees, teachers, results, years, student counts, awards or offers. If a list has no supporting facts, leave it empty; the page hides empty sections. Exception: if the name or category states classes or exams (e.g. "Class 1–12", "JEE NEET"), you may list those as courses with an empty detail.
- Results only if the site states a specific claim; put where it was stated in `source`.
- Review cards paraphrase real review text in your own words ("A parent says…"). Never quote, never use reviewer names. No review text → no review cards and no review themes.
- FAQ must not promise anything unsupported. Unless fees are given, say the centre shares fees on WhatsApp. Never call the demo class free unless the centre says so; the button reads "Book a demo class".
- Teacher names may come from reviews (e.g. "Kailash Sir") with the subject the reviewer mentions; never invent qualifications or years.

### Preview copy style

Warm, clear, short sentences for parents and students. `title` + `titleAccent` form one short headline. Marquee: 5–6 items of 1–3 words. `beforeAfter.today`: what parents see on the Google listing today (based on `website_kind`); `withSite`: what the preview adds. `demoMessage`: the WhatsApp message a parent sends to book a demo class, addressed to the centre by name. `hi`: natural, simple Hindi in Devanagari as spoken in North India (class, batch, demo, fees, JEE, NEET, CBSE can stay in English). `nameHi`: the business name transliterated into Devanagari.

### Messages (first contact + one follow-up)

- 3–4 short lines plus sign-off. No hype, no fake urgency; at most one 🙏 in Hindi.
- Open with one specific, true compliment (rating and review count, or what reviewers praise).
- Write as a team ("we"), because messages are signed by the team.
- Say concretely what they get, e.g. "your centre's own website with a Book-a-demo-class button on WhatsApp".
- The `preview_url` exactly, on its own line, in all four texts.
- Free to look at, no obligation; one easy question ("Can I share details in 2 minutes?").
- If they already have a site, the message names the top 1–2 `improvements` politely and specifically (e.g. "a version of your site that fits phone screens, with one-tap WhatsApp demo booking"). Never call their current site bad. `beforeAfter.today` lists those same gaps, and `withSite` how the preview fixes them.
- Never mention scraping, AI, scoring, or how they were found beyond "I saw your centre on Google".
- Every text ends with the opt-out line (before the signature). English: "Not interested? Just reply STOP and we won't message again." Hindi: "रुचि नहीं है? बस STOP लिखें, हम दोबारा मैसेज नहीं करेंगे।"
- All four texts are signed `<sender.name> | <sender.company>` exactly.
- Follow-ups (sent day 2 only if no reply): 1–2 lines, friendly nudge, same link, same opt-out line.
- Hindi: polite (आप), simple Devanagari; website, demo class, link can stay in English.

## 4. Import, check, deploy

```
npm run agent -- apply
```

`apply` validates every `.out.json` (shape, link in every message, STOP line, sender name, length, 2+ improvements for leads that already have a website). If a lead is "NOT applied", fix that file and run `apply` again until all pass.

Then preview the work locally before deploying: `npm run template:build` must succeed. Spot-check one lead with `npm run template:dev` and open `http://localhost:5173/<slug>` if a browser check is possible.

```
npm run agent -- deploy
```

`deploy` copies each built preview into the proposal repo (`settings.previews.repoPath`, folder `businesses/<project>`), commits and pushes the `preview` branch. Vercel then serves it at `https://<project>-git-preview-<scope>.vercel.app`. A lead moves to the approval queue only once that address loads. If deploy prints WAIT with "not deployed yet", the business needs its Vercel project created once (deploy prints the exact steps); tell the user, and run `npm run agent -- deploy` again afterwards. Note: inside the Claude Code sandbox the live check can show "HTTP 0"; verify the address with PowerShell `Invoke-WebRequest` instead.

## 5. Report and hand over

Run `npm run agent -- report`, then start the dashboard in the background with `npm run dashboard` and tell the user:
- how many leads were found, dropped, built and queued (with names),
- anything that failed (captcha, unreadable site, deploy not logged in),
- that the queue is at http://localhost:4317, where they approve and send each message themselves.

Never send any message to a business yourself, and never mark anything as sent.
