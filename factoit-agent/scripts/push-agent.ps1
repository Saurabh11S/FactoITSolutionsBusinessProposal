# Mirrors this agent's code into the proposal repo (folder factoit-agent/) and pushes the preview branch.
# Lead data never leaves this PC: the copy skips data/, and .gitignore also blocks leads.xlsx and per-lead preview files.
# Usage:  powershell -ExecutionPolicy Bypass -File scripts\push-agent.ps1 [-Message "what changed"]
param([string]$Message = 'Update FactoIT agent')
$ErrorActionPreference = 'Stop'

$src = Split-Path -Parent $PSScriptRoot
$settings = Get-Content (Join-Path $src 'config\settings.json') -Raw | ConvertFrom-Json
$repo = $settings.previews.repoPath
$branch = $settings.previews.branch
$dst = Join-Path $repo 'factoit-agent'

$dirty = git -C $repo status --porcelain -- . ':(exclude)factoit-agent'
if ($dirty) { throw "The proposal repo has other uncommitted changes. Commit or discard them first:`n$dirty" }
git -C $repo checkout -q $branch
git -C $repo pull -q --ff-only origin $branch

# /MIR keeps the copy exact (deleted files are deleted there too). Excluded folders are neither copied nor purged.
# The nested factoit-agent\factoit-agent folder is an older Python version kept locally; it is not published.
robocopy $src $dst /MIR /XD node_modules dist .vercel data .browser (Join-Path $src 'factoit-agent') /XF *.tmp.mts /NFL /NDL /NJH /NJS /NP | Out-Null
if ($LASTEXITCODE -ge 8) { throw "robocopy failed with code $LASTEXITCODE" }

git -C $repo add -A -- factoit-agent
git -C $repo diff --cached --quiet
if ($LASTEXITCODE -eq 0) { 'No agent changes to push.'; return }

git -C $repo diff --cached --stat | Select-Object -Last 1
git -C $repo commit -q -m $Message -m 'Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>'
git -C $repo push -q origin $branch
git -C $repo push -q origin "${branch}:main"
"Pushed factoit-agent to $branch and main."
