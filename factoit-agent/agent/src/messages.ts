import { loadSettings } from './config.js'
import type { Lead } from './types.js'

/** Fixed last nudge (second follow-up), so no writing is needed for it. */
export function finalNudge(lead: Lead, lang: 'en' | 'hi') {
  const s = loadSettings().sender
  return lang === 'hi'
    ? `नमस्ते जी, हम आखिरी बार याद दिला रहे हैं: ${lead.name} की फ्री सैंपल website यहाँ है ${lead.preview_url} (कुछ दिनों में हट जाएगी)। अगर कभी ज़रूरत हो तो बताइए। धन्यवाद 🙏\n${s.name} | ${s.company}`
    : `Hello, a last note from us: the free sample website for ${lead.name} is here ${lead.preview_url} and will be taken down in a few days. If it is ever useful, just reply. Thank you!\n${s.name} | ${s.company}`
}

export function emailSubject(lead: Lead) {
  return `A free website preview for ${lead.name}`
}
