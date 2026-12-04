import { useMemo, useState } from 'react'
import { useLead } from '../App.jsx'
import { Icon, Reveal } from './ui.jsx'

function Chips({ label, options, value, onChange }) {
  return (
    <fieldset className="field">
      <legend>{label}</legend>
      <div className="chips" style={{ marginTop: 8 }}>
        {options.map((o) => (
          <button type="button" key={o} className={`chip ${value === o ? 'on' : ''}`} aria-pressed={value === o} onClick={() => onChange(value === o ? '' : o)}>
            {value === o && <Icon.Check width={14} height={14} />}
            {o}
          </button>
        ))}
      </div>
    </fieldset>
  )
}

/** Enquiry form that writes the WhatsApp message for the parent. Nothing is sent until they tap. */
export default function Enquiry() {
  const { d, c, t, wa } = useLead()
  const b = d.business
  const [f, setF] = useState({ student: '', cls: '', batch: '', phone: '', msg: '' })
  const set = (k) => (v) => setF((cur) => ({ ...cur, [k]: typeof v === 'string' ? v : v.target.value }))

  const classes = (c.courses || []).map((x) => x.name)
  const batches = (c.batches || []).map((x) => `${x.name} · ${x.timing}`)
  const message = useMemo(() => t.enquiryMsg(b.name, f), [t, b.name, f])

  return (
    <section id="enquiry" className="section section-alt">
      <div className="wrap">
        <Reveal className="head">
          <span className="eyebrow">{t.enquiryKicker}</span>
          <h2>{t.enquiryTitle}</h2>
          <p>{t.enquiryLead}</p>
        </Reveal>

        <Reveal className="enquiry">
          <form onSubmit={(e) => e.preventDefault()}>
            <div className="two">
              <label className="field">
                <span>{t.fStudent}</span>
                <input type="text" value={f.student} onChange={set('student')} autoComplete="off" />
              </label>
              <label className="field">
                <span>{t.fPhone}</span>
                <input type="tel" inputMode="tel" value={f.phone} onChange={set('phone')} />
              </label>
            </div>
            {classes.length > 0 ? (
              <Chips label={t.fClass} options={classes} value={f.cls} onChange={set('cls')} />
            ) : (
              <label className="field">
                <span>{t.fClass}</span>
                <input type="text" value={f.cls} onChange={set('cls')} />
              </label>
            )}
            {batches.length > 0 && <Chips label={t.fBatch} options={batches} value={f.batch} onChange={set('batch')} />}
            <label className="field">
              <span>{t.fMsg}</span>
              <input type="text" value={f.msg} onChange={set('msg')} />
            </label>
          </form>

          <aside aria-live="polite">
            <div className="chat">
              <div className="chat-top">
                <span className="chat-av">{b.name.slice(0, 2).toUpperCase()}</span>
                <div>
                  <b>{b.name}</b>
                  <small>WhatsApp</small>
                </div>
              </div>
              <div className="chat-body">
                <div className="bubble">
                  {message.split('\n').map((l, i) => (
                    <div key={i}>{l || ' '}</div>
                  ))}
                </div>
              </div>
            </div>
            <a className="btn btn-gold" href={wa(message)} target="_blank" rel="noopener noreferrer">
              <Icon.WhatsApp width={18} height={18} /> {b.whatsapp ? t.send : t.sendCall}
            </a>
          </aside>
        </Reveal>
      </div>
    </section>
  )
}
