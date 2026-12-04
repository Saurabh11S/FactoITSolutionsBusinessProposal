// Builds every business preview into one site, for a Vercel project whose Root Directory is the repo root:
//   dist/<business>/  ←  businesses/<business>  (served at /<business>/)
// Projects whose Root Directory is a single business folder are not affected by this script.
import { execSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const out = path.join(root, 'dist')
fs.rmSync(out, { recursive: true, force: true })
fs.mkdirSync(out, { recursive: true })

const businesses = fs
  .readdirSync(path.join(root, 'businesses'), { withFileTypes: true })
  .filter((d) => d.isDirectory() && fs.existsSync(path.join(root, 'businesses', d.name, 'package.json')))
  .map((d) => d.name)

const run = (cmd, cwd) => execSync(cmd, { cwd, stdio: 'inherit', env: { ...process.env, CI: 'true' } })

for (const name of businesses) {
  const dir = path.join(root, 'businesses', name)
  console.log(`\n▶ ${name}`)
  run(fs.existsSync(path.join(dir, 'package-lock.json')) ? 'npm ci --no-audit --no-fund' : 'npm install --no-audit --no-fund', dir)
  run(`npx vite build --base=/${name}/ --outDir "${path.join(out, name)}" --emptyOutDir`, dir)
}

// The root page lists nothing: each business only gets its own link.
fs.writeFileSync(
  path.join(out, 'index.html'),
  `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow"><title>FactoIT previews</title>
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;font-family:system-ui,sans-serif;background:#f7f3ec;color:#0b1b33;text-align:center;padding:24px}
a{display:inline-block;margin-top:16px;padding:12px 22px;border-radius:999px;background:#b98f4b;color:#fff;text-decoration:none;font-weight:600}</style></head>
<body><div><h1 style="font-family:Georgia,serif">Website previews by FactoIT</h1><p>Ask FactoIT for the link to your preview.</p><a href="https://factoit.com">FactoIT.com</a></div></body></html>`,
)
console.log(`\nBuilt ${businesses.length} preview(s): ${businesses.join(', ')}`)
