import { useEffect, useState } from 'react'
import { useLead } from '../App.jsx'
import { Icon, Reveal } from './ui.jsx'

const has = (arr) => Array.isArray(arr) && arr.length > 0
const ext = { target: '_blank', rel: 'noopener noreferrer' }
const pad = (i) => String(i + 1).padStart(2, '0')

function initials(name) {
  return name
    .replace(/\(.*?\)/g, '')
    .replace(/[^\p{L}\s]/gu, ' ')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0])
    .join('')
    .toUpperCase()
}

/** "Vidya Academy - Coaching institute" → "Vidya Academy" for tight spaces. */
function shortName(name) {
  return name.split(/\s[-|–]\s|\s\|\s/)[0].trim()
}

function Stars({ n = 5, size = 15 }) {
  return (
    <div className="stars" aria-hidden="true">
      {Array.from({ length: n }).map((_, i) => (
        <Icon.Star key={i} width={size} height={size} />
      ))}
    </div>
  )
}

/* ---------------- preview bar + nav ---------------- */
export function PreviewBar() {
  const { t } = useLead()
  return (
    <div className="preview-bar">
      {t.previewBar}{' '}
      <a href="https://factoit.com" {...ext}>
        FactoIT.com
      </a>
      {t.previewBarTail}
    </div>
  )
}

export function Navbar() {
  const { d, c, t, wa, lang, setLang, langs } = useLead()
  const [scrolled, setScrolled] = useState(false)
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8)
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])
  const b = d.business
  const links = [
    has(c.courses) && ['#courses', t.nav.courses],
    has(c.batches) && ['#batches', t.nav.batches],
    (b.rating || has(c.reviewCards)) && ['#reviews', t.nav.reviews],
    has(c.faq) && ['#faq', t.nav.faq],
    ['#visit', t.nav.visit],
  ].filter(Boolean)
  return (
    <header className={`nav ${scrolled ? 'scrolled' : ''}`}>
      <div className="wrap nav-in">
        <a className="brand" href="#top">
          <span className="mark">{initials(b.name)}</span>
          <span className="brand-name">
            <b>{shortName(b.name)}</b>
            <small>{b.area}</small>
          </span>
        </a>
        <nav className="nav-links" aria-label="Main">
          {links.map(([href, label]) => (
            <a key={href} href={href}>
              {label}
            </a>
          ))}
        </nav>
        {langs.length > 1 && (
          <button type="button" className="lang" onClick={() => setLang(lang === 'en' ? 'hi' : 'en')} aria-label="Change language">
            <Icon.Globe width={15} height={15} /> {lang === 'en' ? 'हिंदी' : 'English'}
          </button>
        )}
        <a className="btn btn-gold btn-sm" href={wa(c.demoMessage)} {...ext}>
          {t.bookDemo}
        </a>
      </div>
    </header>
  )
}

/* ---------------- hero ---------------- */
export function Hero() {
  const { d, c, t, wa } = useLead()
  const b = d.business
  const glance = [
    ...(c.courses || []).slice(0, 3).map((x) => ({ title: x.name, sub: x.detail })),
    b.hours && { title: t.timings, sub: b.hours },
  ].filter(Boolean)
  return (
    <section id="top" className="hero">
      <div className="wrap hero-grid">
        <Reveal>
          <span className="tag">
            {b.rating ? <b>★ {Number(b.rating).toFixed(1)}</b> : null} {c.hero.kicker}
          </span>
          <h1>
            {c.hero.title} <span className="accent">{c.hero.titleAccent}</span>
          </h1>
          {b.nameHi && <div className="hero-name-hi">{b.nameHi}</div>}
          <p className="lede">{c.hero.lead}</p>
          <div className="cta-row">
            <a className="btn btn-gold" href={wa(c.demoMessage)} {...ext}>
              {t.bookDemo}
              <span className="ic">
                <Icon.Arrow width={15} height={15} />
              </span>
            </a>
            <a className="btn btn-line" href={`tel:${b.phoneTel}`}>
              <span className="ic">
                <Icon.Phone width={14} height={14} />
              </span>
              {t.call}
            </a>
          </div>
        </Reveal>

        <Reveal className="profile" delay={120}>
          <div className="profile-top">
            <div>
              <small>{t.glance}</small>
              <b>{shortName(b.name)}</b>
            </div>
            {b.rating ? (
              <div className="score">
                <strong>{Number(b.rating).toFixed(1)}</strong>
                <Stars size={13} />
                <span>{t.reviewsOn(b.reviews)}</span>
              </div>
            ) : null}
          </div>
          {glance.length > 0 && (
            <ul className="profile-list">
              {glance.map((g, i) => (
                <li key={g.title + i}>
                  <span className="n">{pad(i)}</span>
                  <span className="grow">
                    {g.title}
                    {g.sub && <small>{g.sub}</small>}
                  </span>
                </li>
              ))}
            </ul>
          )}
          <a className="btn btn-ink" href={wa(c.demoMessage)} {...ext}>
            <Icon.WhatsApp width={18} height={18} /> {t.demoOnWa}
          </a>
          <div className="profile-note">
            <Icon.Pin width={15} height={15} /> {b.area}, {b.city}
          </div>
        </Reveal>
      </div>
    </section>
  )
}

/* ---------------- trust strip (from the lead's own data) ---------------- */
export function Marquee() {
  const { d, c, t } = useLead()
  const b = d.business
  const items = [
    b.rating && { icon: Icon.Star, title: `${Number(b.rating).toFixed(1)} ${t.rating}`, sub: t.reviewsOn(b.reviews) },
    c.marquee?.[0] && { icon: Icon.Users, title: c.marquee[0], sub: c.marquee[1] || '' },
    b.hours && { icon: Icon.Clock, title: t.timings, sub: b.hours },
    { icon: Icon.WhatsApp, title: t.demoOnWa, sub: t.oneTap },
  ].filter(Boolean)
  return (
    <div className="strip">
      <div className="wrap strip-in">
        {items.slice(0, 4).map((it) => (
          <div className="strip-item" key={it.title}>
            <it.icon width={22} height={22} />
            <div>
              <b>{it.title}</b>
              <span>{it.sub}</span>
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}

/* ---------------- before / after ---------------- */
export function BeforeAfter() {
  const { d, c, t } = useLead()
  const ba = c.beforeAfter
  if (!ba || !has(ba.today)) return null
  const b = d.business
  return (
    <section id="before-after" className="section">
      <div className="wrap">
        <Reveal className="head center">
          <span className="eyebrow">{t.baKicker}</span>
          <h2>{t.baTitle}</h2>
        </Reveal>
        <Reveal className="compare">
          <div className="before">
            <span className="compare-label">{t.baToday}</span>
            <div className="listing">
              <b>{b.name}</b>
              {b.rating ? (
                <div className="r">
                  {b.rating} <Icon.Star width={13} height={13} /> ({b.reviews})
                </div>
              ) : null}
              <small>
                {b.category} · {b.area}
              </small>
              <div className="row">
                <Icon.Phone width={14} height={14} /> {b.phoneDisplay}
              </div>
              {b.website ? (
                <div className="row">
                  <Icon.Globe width={14} height={14} /> {b.website.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '')}
                </div>
              ) : (
                <div className="row off">
                  <Icon.Globe width={14} height={14} /> {t.noWebsite}
                </div>
              )}
            </div>
            <ul className="points">
              {ba.today.map((x) => (
                <li key={x}>
                  <Icon.Cross width={15} height={15} /> {x}
                </li>
              ))}
            </ul>
          </div>
          <div className="after">
            <span className="compare-label">{t.baWith}</span>
            <h3>{t.baAfterTitle}</h3>
            <ul className="points">
              {ba.withSite.map((x) => (
                <li key={x}>
                  <Icon.Check width={16} height={16} /> {x}
                </li>
              ))}
            </ul>
          </div>
        </Reveal>
      </div>
    </section>
  )
}

/* ---------------- highlights ---------------- */
export function Why() {
  const { c, t } = useLead()
  if (!has(c.highlights)) return null
  return (
    <section id="why" className="section section-alt">
      <div className="wrap">
        <Reveal className="head">
          <span className="eyebrow">{t.whyKicker}</span>
          <h2>{t.whyTitle}</h2>
        </Reveal>
        <div className="features">
          {c.highlights.slice(0, 4).map((h, i) => (
            <Reveal key={h.title} className="feature" delay={i * 80}>
              <span className="num">{pad(i)}</span>
              <h3>{h.title}</h3>
              <p>{h.text}</p>
            </Reveal>
          ))}
        </div>
      </div>
    </section>
  )
}

/* ---------------- courses / batches / faculty / results / fees ---------------- */
export function Courses() {
  const { c, t, wa } = useLead()
  if (!has(c.courses)) return null
  return (
    <section id="courses" className="section">
      <div className="wrap">
        <div className="split-head">
          <Reveal className="head">
            <span className="eyebrow">{t.coursesKicker}</span>
            <h2>{t.coursesTitle}</h2>
          </Reveal>
          <a className="btn btn-line btn-sm" href={wa(c.demoMessage)} {...ext}>
            {t.askOnWa}
          </a>
        </div>
        <div className="rows">
          {c.courses.map((x, i) => (
            <Reveal key={x.name} className="row-item" delay={i * 50}>
              <span className="num">{pad(i)}</span>
              <div>
                <h3>{x.name}</h3>
                {x.detail && <p>{x.detail}</p>}
              </div>
              <a className="go" href={wa(`${c.demoMessage} (${x.name})`)} {...ext} aria-label={`${t.askOnWa}: ${x.name}`}>
                <Icon.Arrow width={16} height={16} />
              </a>
            </Reveal>
          ))}
        </div>
      </div>
    </section>
  )
}

export function Batches() {
  const { c, t } = useLead()
  if (!has(c.batches)) return null
  return (
    <section id="batches" className="section section-alt">
      <div className="wrap">
        <Reveal className="head">
          <span className="eyebrow">{t.batchesKicker}</span>
          <h2>{t.batchesTitle}</h2>
        </Reveal>
        <div className="timings">
          {c.batches.map((b, i) => (
            <Reveal key={b.name + b.timing} className="timing" delay={i * 70}>
              <span className="ico">
                <Icon.Clock width={22} height={22} />
              </span>
              <div>
                <small>{b.name}</small>
                <b>{b.timing}</b>
              </div>
            </Reveal>
          ))}
        </div>
      </div>
    </section>
  )
}

export function Faculty() {
  const { c, t } = useLead()
  if (!has(c.faculty)) return null
  return (
    <section id="faculty" className="section">
      <div className="wrap">
        <Reveal className="head">
          <span className="eyebrow">{t.facultyKicker}</span>
          <h2>{t.facultyTitle}</h2>
        </Reveal>
        <div className="people">
          {c.faculty.map((f, i) => (
            <Reveal key={f.name} className="person" delay={i * 60}>
              <span className="monogram">{initials(f.name.replace(/\b(sir|ma'?am|mr|mrs|ms|dr)\b\.?/gi, ''))}</span>
              <h3>{f.name}</h3>
              {f.role && <p>{f.role}</p>}
            </Reveal>
          ))}
        </div>
      </div>
    </section>
  )
}

export function Results() {
  const { c, t } = useLead()
  if (!has(c.results)) return null
  return (
    <section id="results" className="section section-alt">
      <div className="wrap">
        <Reveal className="head">
          <span className="eyebrow">{t.resultsKicker}</span>
          <h2>{t.resultsTitle}</h2>
        </Reveal>
        <div className="results">
          {c.results.map((r, i) => (
            <Reveal key={r.text} className="result" delay={i * 60}>
              <p>{r.text}</p>
              {r.source && <small>{r.source}</small>}
            </Reveal>
          ))}
        </div>
      </div>
    </section>
  )
}

export function Fees() {
  const { c, t, wa } = useLead()
  if (!has(c.fees)) return null
  return (
    <section id="fees" className="section">
      <div className="wrap">
        <Reveal className="head">
          <span className="eyebrow">{t.feesKicker}</span>
          <h2>{t.feesTitle}</h2>
          <p>{t.feesNote}</p>
        </Reveal>
        <div className="prices">
          {c.fees.map((f, i) => (
            <Reveal key={f.item} className="price" delay={i * 50}>
              <h3>{f.item}</h3>
              <div className="foot">
                <div>
                  <small>{f.note}</small>
                  <strong>{f.amount}</strong>
                </div>
                <a className="btn btn-ink btn-sm" href={wa(`${c.demoMessage} (${f.item})`)} {...ext}>
                  {t.askOnWa}
                </a>
              </div>
            </Reveal>
          ))}
        </div>
      </div>
    </section>
  )
}

/* ---------------- reviews ---------------- */
export function Reviews() {
  const { d, c, t } = useLead()
  const b = d.business
  if (!b.rating && !has(c.reviewCards)) return null
  return (
    <section id="reviews" className="section dark">
      <div className="wrap">
        <Reveal className="head">
          <span className="eyebrow">{t.reviewsKicker}</span>
          <h2>{t.reviewsTitle}</h2>
        </Reveal>
        {b.rating ? (
          <Reveal className="rating-block">
            <div>
              <div className="big">{Number(b.rating).toFixed(1)}</div>
              <Stars size={18} />
              <small>{t.fromReviews(b.reviews)}</small>
            </div>
            {has(c.reviewThemes) && (
              <div className="themes">
                {c.reviewThemes.map((x) => (
                  <span key={x}>{x}</span>
                ))}
              </div>
            )}
          </Reveal>
        ) : null}
        {has(c.reviewCards) && (
          <div className="quotes">
            {c.reviewCards.map((r, i) => (
              <Reveal key={r.text} className="quote" delay={i * 80}>
                <span className="mark-q">“</span>
                <p>{r.text}</p>
                <footer>
                  <b>{r.tag}</b>
                  <span>{t.paraphrased}</span>
                </footer>
              </Reveal>
            ))}
          </div>
        )}
      </div>
    </section>
  )
}

/* ---------------- faq ---------------- */
export function FAQ() {
  const { c, t, wa } = useLead()
  const [open, setOpen] = useState(0)
  if (!has(c.faq)) return null
  return (
    <section id="faq" className="section section-alt">
      <div className="wrap faq-grid">
        <Reveal className="head">
          <span className="eyebrow">{t.faqKicker}</span>
          <h2>{t.faqTitle}</h2>
          <p>{t.faqLead}</p>
          <a className="btn btn-line btn-sm" style={{ marginTop: 22 }} href={wa(c.demoMessage)} {...ext}>
            <Icon.WhatsApp width={16} height={16} /> {t.askOnWa}
          </a>
        </Reveal>
        <div className="faq">
          {c.faq.map((f, i) => (
            <div key={f.q} className={`faq-item ${open === i ? 'open' : ''}`}>
              <button type="button" className="faq-q" aria-expanded={open === i} onClick={() => setOpen(open === i ? -1 : i)}>
                {f.q}
                <span className="pm">
                  <Icon.Plus width={16} height={16} />
                </span>
              </button>
              <div className="faq-a">
                <p>{f.a}</p>
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  )
}

/* ---------------- visit ---------------- */
export function Visit() {
  const { d, c, t, wa } = useLead()
  const b = d.business
  const mapQ = b.lat && b.lng ? `${b.lat},${b.lng}` : encodeURIComponent(`${b.name}, ${b.address}`)
  return (
    <section id="visit" className="section">
      <div className="wrap visit">
        <Reveal className="visit-card">
          <span className="eyebrow">{t.visitKicker}</span>
          <h2>{t.visitTitle}</h2>
          <ul className="info">
            {b.address && (
              <li>
                <Icon.Pin width={20} height={20} />
                <div>
                  <b>{t.address}</b>
                  <span>{b.address}</span>
                </div>
              </li>
            )}
            {b.hours && (
              <li>
                <Icon.Clock width={20} height={20} />
                <div>
                  <b>{t.hours}</b>
                  <span>{b.hours}</span>
                </div>
              </li>
            )}
            <li>
              <Icon.Phone width={20} height={20} />
              <div>
                <b>{t.phone}</b>
                <a href={`tel:${b.phoneTel}`}>{b.phoneDisplay}</a>
              </div>
            </li>
          </ul>
          <a className="btn btn-gold" href={wa(c.demoMessage)} {...ext}>
            {t.bookDemo}
          </a>
        </Reveal>
        <Reveal className="map" delay={100}>
          <iframe title={`Map: ${b.name}`} loading="lazy" referrerPolicy="no-referrer-when-downgrade" src={`https://maps.google.com/maps?q=${mapQ}&z=16&output=embed`} />
        </Reveal>
      </div>
    </section>
  )
}

/* ---------------- FactoIT band + footer ---------------- */
export function Pitch() {
  const { t } = useLead()
  return (
    <section className="band">
      <div className="wrap band-in">
        <div>
          <small>{t.pitchKicker}</small>
          <h2>{t.pitchTitle}</h2>
          <p>{t.pitchText}</p>
        </div>
        <div>
          <ul className="perks">
            {t.perks.map((p) => (
              <li key={p}>
                <Icon.Check width={15} height={15} /> {p}
              </li>
            ))}
          </ul>
          <a className="btn btn-ink" href="https://factoit.com" {...ext}>
            {t.pitchCta} <Icon.Arrow width={16} height={16} />
          </a>
        </div>
      </div>
    </section>
  )
}

export function Footer() {
  const { d, t } = useLead()
  return (
    <footer className="footer">
      <div className="wrap footer-in">
        <p>
          <b>{d.business.name}</b> · {d.business.area}, {d.business.city}
        </p>
        <p>{t.footer(d.sourceNote || '')}</p>
      </div>
    </footer>
  )
}

export function StickyCTA() {
  const { d, c, t, wa } = useLead()
  return (
    <div className="sticky-cta">
      <a className="btn btn-gold" href={wa(c.demoMessage)} {...ext}>
        {t.bookDemo}
      </a>
      <a className="btn btn-line" href={`tel:${d.business.phoneTel}`} aria-label={t.call}>
        <Icon.Phone width={18} height={18} />
      </a>
    </div>
  )
}
