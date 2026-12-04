/** Normalises an Indian phone number. Mobile numbers start with 6-9 and can have WhatsApp. */
export function parseIndianPhone(raw: string): { display: string; e164: string; mobile: boolean } | null {
  if (!raw) return null
  let digits = raw.replace(/\D/g, '')
  if (digits.startsWith('91') && digits.length === 12) digits = digits.slice(2)
  if (digits.startsWith('0')) digits = digits.slice(1)
  if (digits.length !== 10) return null
  const mobile = /^[6-9]/.test(digits)
  return { display: raw.trim(), e164: `+91${digits}`, mobile }
}

/** wa.me link for checking that a number has WhatsApp (opens the chat in WhatsApp Web/app). */
export function waCheckLink(raw: string): string {
  const p = parseIndianPhone(raw)
  return p?.mobile ? `https://wa.me/${p.e164.slice(1)}` : ''
}

export function waSendLink(raw: string, text: string): string {
  const p = parseIndianPhone(raw)
  return p?.mobile ? `https://wa.me/${p.e164.slice(1)}?text=${encodeURIComponent(text)}` : ''
}
