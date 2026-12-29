#!/usr/bin/env node
/**
 * Pushes clean formal snapshots to the PRIVATE GitHub repository.
 * Local WIP commits/branches in the workspace repository are NEVER pushed.
 *
 * Usage:
 *   node tools/github/publish-release.mjs --init [--dry-run]
 *   node tools/github/publish-release.mjs --version v1.0.0 --notes "正式首发" [--gh-release] [--dry-run]
 */
import fs from 'node:fs'
import path from 'node:path'
import { execFileSync, spawnSync } from 'node:child_process'

const root = path.resolve(import.meta.dirname, '..', '..')
const stage = path.join(root, '.github-release-stage')
const cfg = JSON.parse(fs.readFileSync(path.join(root, 'github-release.config.json'), 'utf8'))
const owner = cfg.owner
const repo = cfg.repo
const repoFull = `${owner}/${repo}`
const remoteUrl = `https://github.com/${repoFull}.git`

const args = process.argv.slice(2)
const hasFlag = (f) => args.includes(f)
const getOpt = (name) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : undefined }
const initMode = hasFlag('--init')
const version = getOpt('--version')
const dryRun = hasFlag('--dry-run')
const createGhRelease = hasFlag('--gh-release')
const notesFileOpt = getOpt('--notes-file')
const titleOpt = getOpt('--title')

if ((!initMode && !version) || (initMode && version)) {
  throw new Error('Specify exactly one of --init or --version vX.Y.Z')
}
if (version && !/^v\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/.test(version)) {
  throw new Error(`Invalid semantic version tag: ${version}`)
}
if (cfg.private !== true) throw new Error('github-release.config.json must keep private: true')

function git(cwd, ...gitArgs) {
  return execFileSync('git', ['-c', 'core.quotepath=false', ...gitArgs], { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim()
}
function gitOk(cwd, ...gitArgs) {
  const r = spawnSync('git', ['-c', 'core.quotepath=false', ...gitArgs], { cwd, encoding: 'utf8' })
  return r.status === 0
}
function ghJson(...ghArgs) {
  const out = execFileSync('gh', ghArgs, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
  return JSON.parse(out)
}

// 1. Hard gate: target GitHub repository must exist and be PRIVATE before any push.
const repoInfo = ghJson('repo', 'view', repoFull, '--json', 'nameWithOwner,visibility,isPrivate')
if (!repoInfo.isPrivate || String(repoInfo.visibility).toUpperCase() !== 'PRIVATE') {
  throw new Error(`Refusing to push: ${repoFull} is not PRIVATE (${JSON.stringify(repoInfo)})`)
}

const excludedDirs = new Set([
  '.git', 'node_modules', 'dist', 'dist-tt', 'dist-web', '.tmp', '.dycard',
  '.claude', '.agents', '.cursor', '.codex', '.trae', '.workbuddy',
  '.home', '.npm', '.fnm_shell', '.cache', '.local', '.config', '.pki', '.artifacts',
  '.precheck', '.patches', '.turbo', '.swc', '.temp', '__pycache__',
])
const excludedFiles = (name) =>
  name === '.env' || (name.startsWith('.env.') && name !== '.env.example') ||
  name === '.skill_token' || name === '.bash_history' || name === '.Xauthority' ||
  name.endsWith('.log') || name.endsWith('.remote') || name.endsWith('.swp') || name.endsWith('.swo') ||
  name.startsWith('chrome-')

const binaryExts = new Set(['.png', '.webp', '.jpg', '.jpeg', '.gif', '.mp3', '.wav', '.ogg', '.woff2', '.ttf', '.wasm', '.zip', '.gz'])
const secretPatterns = [
  /gh[pousr]_[A-Za-z0-9]{20,}/,
  /github_pat_[A-Za-z0-9_]{20,}/,
  /sk-[A-Za-z0-9]{32,}/,
  /-----BEGIN (?:RSA |OPENSSH |EC |DSA )?PRIVATE KEY-----/,
  new RegExp(['x-access-token:', '[^@\\s]{4,}@'].join('')),
]

let fileCount = 0
let totalBytes = 0
function cleanStageWorktree() {
  fs.mkdirSync(stage, { recursive: true })
  for (const entry of fs.readdirSync(stage)) {
    if (entry === '.git') continue
    fs.rmSync(path.join(stage, entry), { recursive: true, force: true })
  }
}
function copyFiltered(src, dst) {
  const st = fs.lstatSync(src)
  if (st.isSymbolicLink()) throw new Error(`Refusing symlink in release export: ${src}`)
  if (st.isDirectory()) {
    if (excludedDirs.has(path.basename(src))) return
    fs.mkdirSync(dst, { recursive: true })
    for (const child of fs.readdirSync(src)) {
      if (excludedDirs.has(child) || excludedFiles(child)) continue
      copyFiltered(path.join(src, child), path.join(dst, child))
    }
    return
  }
  if (excludedFiles(path.basename(src))) return
  fs.mkdirSync(path.dirname(dst), { recursive: true })
  fs.copyFileSync(src, dst)
  fileCount++
  totalBytes += st.size
}
function validateStage() {
  const problems = []
  function walk(dir) {
    for (const entry of fs.readdirSync(dir)) {
      if (entry === '.git') continue
      const p = path.join(dir, entry)
      const st = fs.lstatSync(p)
      if (st.isSymbolicLink()) { problems.push('symlink: ' + p); continue }
      if (st.isDirectory()) { walk(p); continue }
      if (st.size > 95 * 1024 * 1024) problems.push(`file >95MB: ${p} (${(st.size / 1048576).toFixed(1)}MB)`)
      if (!binaryExts.has(path.extname(p).toLowerCase()) && st.size <= 3 * 1024 * 1024) {
        const text = fs.readFileSync(p, 'utf8')
        for (const re of secretPatterns) {
          if (re.test(text)) problems.push(`secret pattern ${re} in ${path.relative(stage, p)}`)
        }
      }
    }
  }
  walk(stage)
  if (problems.length) throw new Error('Release safety check failed:\n' + problems.join('\n'))
}

// 2. Prepare clean release snapshot (independent git history containing ONLY snapshots).
cleanStageWorktree()
if (!fs.existsSync(path.join(stage, '.git'))) {
  git(stage, 'init', '-b', 'main')
  git(stage, 'config', 'user.name', 'BaoChai Release Bot')
  git(stage, 'config', 'user.email', 'release@local.private')
}
// Align stage history with existing remote main if present (for fast-forward linear snapshots).
const remoteHeadOut = execFileSync('git', ['ls-remote', remoteUrl, 'refs/heads/main'], { encoding: 'utf8' }).trim()
if (remoteHeadOut) {
  git(stage, 'fetch', '--no-tags', remoteUrl, 'main')
  git(stage, 'checkout', '-B', 'main', 'FETCH_HEAD')
  cleanStageWorktree()
}

const hexDir = fs.readdirSync(root).find((d) => /^[0-9a-f]{32,}$/i.test(d) && fs.statSync(path.join(root, d)).isDirectory())
const whitelist = [
  'README.md', 'LICENSE', 'THIRD_PARTY_NOTICES.md', 'CHANGELOG.md', '.gitignore', '.gitattributes',
  hexDir, 'planning', 'tools', 'qa-reports',
].filter(Boolean)
if (fs.existsSync(path.join(root, 'card-project'))) whitelist.push('card-project')

for (const rel of whitelist) {
  const src = path.join(root, rel)
  if (fs.existsSync(src)) copyFiltered(src, path.join(stage, rel))
}

const label = initMode ? 'initial-baseline' : version
const resolvedNotesFile = notesFileOpt ? path.resolve(root, notesFileOpt) : null
const fullNotes = resolvedNotesFile ? fs.readFileSync(resolvedNotesFile, 'utf8') : (getOpt('--notes') || '')
const notes = getOpt('--notes') || (fullNotes ? fullNotes.split(/\r?\n/).find((l) => l.trim())?.trim() || '' : '')
const sourceCommit = git(root, 'rev-parse', 'HEAD')
fs.writeFileSync(path.join(stage, 'RELEASE-MANIFEST.json'), JSON.stringify({
  label,
  channel: initMode ? 'initial-baseline' : 'formal-release',
  createdAt: new Date().toISOString(),
  sourceLocalCommit: sourceCommit,
  notes,
  originalWork: 'WRECK IT! by TAN-Yiyang (MIT code / CC BY 4.0 artwork & music)',
}, null, 2))

validateStage()

if (dryRun) {
  console.log(JSON.stringify({ dryRun: true, repo: repoFull, visibility: repoInfo.visibility, label, fileCount, sizeMB: +(totalBytes / 1048576).toFixed(2) }, null, 2))
  process.exit(0)
}

// 3. Commit and non-force push ONLY main (and optional formal tag) to GitHub.
git(stage, 'add', '-A')
if (!gitOk(stage, 'diff', '--cached', '--quiet')) {
  git(stage, 'commit', '--no-gpg-sign', '-m', initMode ? 'chore: 初始化私有仓库基线（规划确认与原版参考）' : `release: ${version}`)
} else {
  throw new Error('Release snapshot has no changes relative to previous GitHub main; refusing empty duplicate release.')
}

const commitSha = git(stage, 'rev-parse', 'HEAD')
if (version) {
  const remoteTag = execFileSync('git', ['ls-remote', '--tags', remoteUrl, `refs/tags/${version}`], { encoding: 'utf8' }).trim()
  if (remoteTag) throw new Error(`Tag ${version} already exists on GitHub; refusing to overwrite published tags.`)
  git(stage, 'tag', '-a', version, '-m', notes || `Release ${version}`)
  git(stage, 'push', '--atomic', remoteUrl, 'HEAD:refs/heads/main', `refs/tags/${version}:refs/tags/${version}`)
} else {
  git(stage, 'push', remoteUrl, 'HEAD:refs/heads/main')
}

// 4. Verify remote commit and private visibility.
const afterHead = execFileSync('git', ['ls-remote', remoteUrl, 'refs/heads/main'], { encoding: 'utf8' }).trim().split(/\s+/)[0]
if (afterHead !== commitSha) throw new Error(`Remote main mismatch after push: expected ${commitSha}, got ${afterHead}`)
const verifyInfo = ghJson('repo', 'view', repoFull, '--json', 'nameWithOwner,visibility,isPrivate,url')
if (!verifyInfo.isPrivate) throw new Error('CRITICAL: Repository visibility is no longer PRIVATE after push!')

if (createGhRelease && version) {
  const ghArgs = ['release', 'create', version, '--repo', repoFull, '--title', titleOpt || `${version} 正式版`]
  if (resolvedNotesFile) ghArgs.push('--notes-file', resolvedNotesFile)
  else ghArgs.push('--notes', notes || `正式版本 ${version}`)
  execFileSync('gh', ghArgs, { stdio: 'inherit' })
}

console.log(JSON.stringify({
  pushed: true, repo: verifyInfo.url, visibility: verifyInfo.visibility, isPrivate: verifyInfo.isPrivate,
  branch: 'main', commit: commitSha, tag: version || null, label, fileCount, sizeMB: +(totalBytes / 1048576).toFixed(2),
}, null, 2))
