// Puts a message in front of everybody who has Steady, or takes it down. No new version needed.
//   npm run message        (or double-click "Steady Message.cmd")
import { execFileSync } from 'node:child_process'
import { resolve } from 'node:path'
import { createInterface } from 'node:readline/promises'
import { nextSeq, NOTE_FILE, openNote, saveNote, updateKey } from './ota.mjs'

const SITE = 'https://steady-habits-ten.vercel.app'
const rl = createInterface({ input: process.stdin, output: process.stdout })
const git = (...a) => execFileSync('git', a, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim()
const stop = (why) => { console.error(`\nSTOPPED: ${why}\nNothing was sent.`); process.exit(1) }
const ask = async (q, or = '') => (await rl.question(q)).trim() || or
const https = (v, what) => {
  if (!v) return null
  try { const u = new URL(v); if (u.protocol === 'https:' && !u.username) return u.href } catch { /* below */ }
  return stop(`the ${what} must be a full address that starts with https://`)
}

try {
  if (resolve(git('rev-parse', '--show-toplevel')).toLowerCase() !== resolve('.').toLowerCase()) stop('Git is not rooted in the Steady folder.')
  if (git('branch', '--show-current') !== 'main') stop('you are not on the main branch. Run: git switch main')
  const key = updateKey()
  git('fetch', 'origin', 'main')
  if (git('rev-list', '--count', 'HEAD..origin/main') !== '0') stop('GitHub has changes this computer does not. Run: git pull')
  // Sending would carry these along, and they were never checked.
  if (git('rev-list', '--count', 'origin/main..HEAD') !== '0') stop('there is a saved change that was never published. Release it first.')
  let live
  try { live = openNote(git('show', `HEAD:${NOTE_FILE}`), key) } catch { stop('no version with updates has been published yet. Run Release Steady first.') }

  console.log(`Showing now: ${live.notice ? `"${live.notice.title}" (${live.notice.kind})` : 'nothing'}\n`)
  console.log('1  Maintenance: say something is being worked on\n2  We have moved: say where the new Steady is\n3  Take the message down')
  const pick = await ask('\nType 1, 2 or 3: ')
  let notice = null, home = live.home
  const id = String(Date.now())
  if (pick === '1') {
    const text = await ask('What is happening, in one line (Enter for "I am mending something. It should not take long."): ', 'I am mending something. It should not take long.')
    notice = { kind: 'maintenance', id, title: 'Back soon', text: text.slice(0, 400) }
  } else if (pick === '2') {
    console.log('\nPress Enter to skip any address you do not have.')
    const android = https(await ask('Google Play address: '), 'Google Play address')
    const ios = https(await ask('App Store address: '), 'App Store address')
    const web = https(await ask('New website address: '), 'website address')
    if (!android && !ios && !web) stop('a move needs at least one address.')
    const text = await ask('What to say, in one line (Enter for "Steady has a new home. Bring your days with you."): ', 'Steady has a new home. Bring your days with you.')
    notice = { kind: 'moved', id, title: 'New address', text: text.slice(0, 400), android, ios, web }
    if (web) {
      console.log('\nPhones look for updates at one address. If the new website will serve them, they should follow it.\nSay yes only when the new website already shows Steady, or phones will find nothing there.')
      if (/^y(es)?$/i.test(await ask('Move phones to the new website for updates? Type y for yes: '))) {
        const r = await fetch(new URL('/ota/manifest.json', web)).catch(() => null)
        try { openNote(await r.text(), key) } catch { stop('the new website does not serve a Steady update signed by your key yet.') }
        home = new URL(web).origin
      }
    }
  } else if (pick !== '3') stop('nothing was chosen.')

  console.log(notice ? `\nEverybody will see:\n  ${notice.title.toUpperCase()}\n  ${notice.text}\nThey can always go past it to their habits.` : '\nThe message will go away.')
  if (!/^y(es)?$/i.test(await ask('\nSend it? Type y for yes: '))) stop('you said no.')
  saveNote({ ...live, seq: nextSeq(live), ...(home ? { home } : {}), notice }, key)
  git('commit', '-q', '-m', notice ? `Message: ${notice.kind}` : 'Message taken down', '--', NOTE_FILE)
  try { execFileSync('git', ['-c', 'credential.username=ashfaqjareed', 'push', 'origin', 'main'], { stdio: ['ignore', 'inherit', 'inherit'] }) } catch {
    console.error('\nThe message is saved on this computer but did not reach GitHub.\nCheck your internet, then run:  git -c credential.username=ashfaqjareed push origin main')
    process.exit(1)
  }
  console.log('\nSent to GitHub. Waiting for the website')
  const want = openNote(git('show', `HEAD:${NOTE_FILE}`), key).seq
  let ok = false
  for (let i = 0; i < 20 && !ok; i++) {
    await new Promise((r) => setTimeout(r, 10_000))
    process.stdout.write('.')
    try { ok = openNote(await (await fetch(`${SITE}/ota/manifest.json`, { cache: 'no-store' })).text(), key).seq === want } catch { /* try again */ }
  }
  console.log(ok ? '\n\nDONE. People see it the next time they open Steady.' : '\n\nIt has not shown up yet. Open vercel.com, choose the Steady project, then Deployments, and read the top row.')
} catch (e) { stop(e.message.split('\n')[0]) } finally { rl.close() }
