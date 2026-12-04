import { createContext, useContext, useEffect, useState } from 'react'
import { LABELS } from './i18n.js'
import Enquiry from './components/Enquiry.jsx'
import {
  BeforeAfter,
  Batches,
  Courses,
  Faculty,
  FAQ,
  Fees,
  Footer,
  Hero,
  Marquee,
  Navbar,
  Pitch,
  PreviewBar,
  Results,
  Reviews,
  StickyCTA,
  Visit,
  Why,
} from './components/Sections.jsx'

// Each lead is its own chunk, loaded only when its URL is opened.
const LEADS = import.meta.glob('./leads/*.json', { import: 'default' })

const Ctx = createContext(null)
/** Returns { d: lead data, c: content in the current language, t: labels, lang, setLang, wa(text) }. */
export const useLead = () => useContext(Ctx)

function slugFromPath() {
  return decodeURIComponent(window.location.pathname.replace(/^\/+|\/+$/g, '').split('/')[0] || '')
}

// A business folder exported to the proposal repo holds exactly one lead: show it at "/".
const ONLY = Object.keys(LEADS).length === 1 ? Object.keys(LEADS)[0].replace(/^\.\/leads\/|\.json$/g, '') : ''

export default function App() {
  // A single-business build may be served under a sub-path (e.g. /vidya-academy/), so it always shows its one lead.
  const slug = ONLY || slugFromPath()
  const [state, setState] = useState({ status: slug ? 'loading' : 'home', data: null })
  const [lang, setLang] = useState('en')

  useEffect(() => {
    if (!slug) return
    const loader = LEADS[`./leads/${slug}.json`]
    if (!loader) {
      setState({ status: 'missing', data: null })
      return
    }
    loader().then((data) => {
      // Strip invisible direction marks / private-use glyphs that Google sometimes leaves in text.
      const clean = (s) => (typeof s === 'string' ? s.replace(/[​-‏‪-‮⁠﻿-]/g, '').replace(/\s+/g, ' ').trim() : s)
      for (const k of Object.keys(data.business)) data.business[k] = clean(data.business[k])
      const expired = data.expires && new Date(data.expires + 'T23:59:59') < new Date()
      setState({ status: expired ? 'expired' : 'ready', data })
      const params = new URLSearchParams(window.location.search)
      const wanted = params.get('lang')
      setLang(wanted && data[wanted] ? wanted : data.langs?.[0] || 'en')
      document.title = `${data.business.name} | ${data.business.area}`
    })
  }, [slug])

  useEffect(() => {
    document.documentElement.lang = lang
  }, [lang])

  if (state.status === 'loading') return <div className="center-page" />
  if (state.status !== 'ready') return <Notice kind={state.status} />

  const d = state.data
  const value = {
    d,
    c: d[lang] || d.en,
    t: LABELS[lang] || LABELS.en,
    lang,
    setLang,
    langs: (d.langs || ['en']).filter((l) => d[l]),
    wa: (text) => (d.business.whatsapp ? `https://wa.me/${d.business.whatsapp}?text=${encodeURIComponent(text)}` : `tel:${d.business.phoneTel}`),
  }

  return (
    <Ctx.Provider value={value}>
      <PreviewBar />
      <Navbar />
      <main>
        <Hero />
        <Marquee />
        <BeforeAfter />
        <Why />
        <Courses />
        <Batches />
        <Faculty />
        <Results />
        <Fees />
        <Reviews />
        <Enquiry />
        <FAQ />
        <Visit />
        <Pitch />
      </main>
      <Footer />
      <StickyCTA />
    </Ctx.Provider>
  )
}

function Notice({ kind }) {
  const t = LABELS.en
  const h = LABELS.hi
  const expired = kind === 'expired'
  return (
    <div className="center-page">
      <div className="notice">
        <span className="mark">F</span>
        <h1>{expired ? t.expiredTitle : t.homeTitle}</h1>
        <p>{expired ? t.expiredText : t.homeText}</p>
        <p>{expired ? h.expiredText : h.homeText}</p>
        <a className="btn btn-gold" href="https://factoit.com" target="_blank" rel="noopener noreferrer">
          FactoIT.com
        </a>
      </div>
    </div>
  )
}
