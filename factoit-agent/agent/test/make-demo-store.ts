// Creates a throwaway leads file with one queued lead, for testing the dashboard.
// Usage: FACTOIT_LEADS_FILE=<path> npx tsx test/make-demo-store.ts
import { Store } from '../src/sheet.js'
import { emptyLead } from '../src/types.js'

const store = await Store.open()
store.leads = []
store.log = []
store.add(
  emptyLead({
    id: 'L9001',
    slug: 'sample-coaching',
    name: 'Sample Coaching Centre',
    status: 'queued',
    score: 7,
    score_reasons: '+3 112 reviews; +2 rating 4.8; +3 no website on Google',
    niche: 'coaching centre',
    city: 'Ghaziabad',
    area: 'Indirapuram',
    category: 'Coaching Center',
    rating: 4.8,
    reviews: 112,
    phone: '098765 43210',
    whatsapp_link: 'https://wa.me/919876543210',
    maps_url: 'https://maps.google.com/?q=28.6411,77.3709',
    preview_url: 'http://localhost:4318/sample-coaching',
    msg_en: 'Hello, I saw Sample Coaching Centre on Google (4.8 from 112 reviews).\nWe made a free sample website for you:\nhttp://localhost:4318/sample-coaching\nNot interested? Just reply STOP.\n[Your name] | FactoIT',
    msg_hi: 'नमस्ते जी 🙏\nGoogle पर सैंपल कोचिंग सेंटर को 4.8 रेटिंग देखकर अच्छा लगा।\nhttp://localhost:4318/sample-coaching\nरुचि नहीं है? बस STOP लिखें।\n[Your name] | FactoIT',
  }),
)
await store.save()
console.log(`Demo store written to ${store.file}`)
