// Publishes a new version of Steady, asking before anything goes public.
//   npm run release        (or double-click "Release Steady.cmd")
import { execFileSync, execSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { createInterface } from 'node:readline/promises'
import { openNote, updateKey } from './ota.mjs'

const SITE = 'https://steady-habits-ten.vercel.app'
const rl = createInterface({ input: process.stdin, output: process.stdout })
const step = (n, text) => console.log(`\n=== ${n} of 6: ${text} ===`)
const git = (...a) => execFileSync('git', a, { encoding: 'utf8' }).trim()
const run = (cmd) => execSync(cmd, { stdio: ['ignore', 'inherit', 'inherit'] })
const read = (f) => readFileSync(f, 'utf8')
const num = (v) => v.split('.').reduce((n, x) => n * 100 + Number(x), 0)
let undo = null
const stop = (why) => { undo?.(); console.error(`\nSTOPPED: ${why}\nNothing was published.`); process.exit(1) }

try {
  step(1, 'Checking the folder')
  updateKey()
  if (resolve(git('rev-parse', '--show-toplevel')).toLowerCase() !== resolve('.').toLowerCase()) stop('Git is not rooted in the Steady folder.')
  if (git('branch', '--show-current') !== 'main') stop('you are not on the main branch. Run: git switch main')
  git('fetch', 'origin', 'main')
  if (git('rev-list', '--count', 'HEAD..origin/main') !== '0') stop('GitHub has changes this computer does not. Run: git pull')
  if (!existsSync('node_modules')) run('npm ci')
  // What GitHub has is what people have. A build that was never published does not count.
  let live = '3.0.0'
  try { live = JSON.parse(execFileSync('git', ['show', 'HEAD:public/download/latest.json'], { encoding: 'utf8', stdio: 'pipe' })).version } catch { /* first release made this way */ }
  const now = JSON.parse(read('package.json')).version
  console.log(`Published: ${live}`)

  step(2, 'The new version number')
  const [a, b, c] = live.split('.').map(Number)
  const suggest = num(now) > num(live) ? now : `${a}.${b}.${c + 1}`
  console.log(`Small fix: ${a}.${b}.${c + 1}    New feature: ${a}.${b + 1}.0    Big change: ${a + 1}.0.0`)
  const version = (await rl.question(`New version (press Enter for ${suggest}): `)).trim() || suggest
  if (!/^\d{1,2}\.\d{1,2}\.\d{1,2}$/.test(version)) stop(`"${version}" is not a version. It must look like 3.1.0`)
  if (num(version) <= num(live)) stop(`${version} is not newer than ${live}. Phones would refuse it.`)
  console.log('People see the next line after they update. Keep it short, like: Five new widgets')
  const what = (await rl.question('What changed, in one line: ')).trim() || 'Fixes and improvements'

  const before = ['package.json', 'package-lock.json'].map((f) => [f, read(f)])
  undo = () => before.forEach(([f, s]) => writeFileSync(f, s))
  if (version !== now) run(`npm version ${version} --no-git-tag-version`)

  step(3, 'Attacking it (tests)')
  run('npm test')

  step(4, 'Building and checking the Android app. This takes a few minutes')
  process.env.STEADY_NEWS = what
  run('npm run apk')

  step(5, 'Publishing')
  git('add', '-A')
  const files = git('diff', '--cached', '--name-only').split('\n')
  const secret = files.filter((f) => /\.(jks|keystore|p12|pem|steadykeys)$|keystore\.properties$|(^|\/)\.env/i.test(f))
  if (secret.length) { git('reset', '-q'); stop(`these must never be public: ${secret.join(', ')}`) }
  console.log(`Want to try it on your own phone first? The new app is public/download/steady.apk in this folder.\n`)
  console.log(`These files will become public:\n  ${files.join('\n  ')}`)
  if (!/^y(es)?$/i.test((await rl.question(`\nPublish Steady ${version} to everyone? Type y for yes: `)).trim())) { git('reset', '-q'); stop('you said no.') }
  execFileSync('git', ['commit', '-q', '-m', `Steady ${version}: ${what}`], { stdio: 'inherit' })
  undo = null
  try { run('git -c credential.username=ashfaqjareed push origin main') } catch {
    console.error('\nThe version is saved on this computer but did not reach GitHub.\nCheck your internet, then run:  git -c credential.username=ashfaqjareed push origin main')
    process.exit(1)
  }

  step(6, 'Waiting for the website')
  const sha = JSON.parse(read('public/download/latest.json')).sha256
  let ok = false
  for (let i = 0; i < 20 && !ok; i++) {
    await new Promise((r) => setTimeout(r, 15_000))
    process.stdout.write('.')
    try {
      const r = await fetch(`${SITE}/download/steady.apk`, { cache: 'no-store' })
      const same = async (x, want) => x.ok && createHash('sha256').update(Buffer.from(await x.arrayBuffer())).digest('hex') === want
      const note = openNote(await (await fetch(`${SITE}/ota/manifest.json`, { cache: 'no-store' })).text(), updateKey())
      ok = note.apk.sha256 === sha && await same(r, sha) && await same(await fetch(`${SITE}/ota/web.zip`, { cache: 'no-store' }), note.web.sha256)
    } catch { /* try again */ }
  }
  console.log(ok
    ? `\n\nDONE. Steady ${version} is live, and the download and the update are exactly what was built here.\nPhones will offer it the next time they open Steady.\n${SITE}`
    : `\n\nPushed, but the new download has not shown up yet. Open vercel.com, choose the Steady project, then Deployments, and read the top row.`)
} catch (e) {
  stop(e.message.split('\n')[0])
} finally { rl.close() }
