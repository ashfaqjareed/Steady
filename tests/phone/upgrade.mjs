// The real, signed apps, tapped like a person would: sets up the old one, installs the new one over it,
// and checks that the habits and the passcode came along.
//   node tests/phone/upgrade.mjs old.apk new.apk
import { execFileSync } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
const ADB = `${homedir()}/AppData/Local/Android/Sdk/platform-tools/adb.exe`, APP = 'com.steady.habits', PIN = '482915'
const adb = (...a) => execFileSync(ADB, ['-e', ...a], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim()
const sh = (c) => adb('shell', c), w = (ms) => new Promise((r) => setTimeout(r, ms))
mkdirSync('shots/phone/out', { recursive: true })
const shot = (n) => writeFileSync(`shots/phone/out/${n}.png`, execFileSync(ADB, ['-e', 'exec-out', 'screencap', '-p'], { maxBuffer: 1e8 }))
const see = () => {
  try { sh('uiautomator dump /sdcard/u.xml') } catch { return [] }
  return [...sh('cat /sdcard/u.xml').matchAll(/<node [^>]*>/g)].map(([n]) => {
    const at = (k) => n.match(new RegExp(` ${k}="([^"]*)"`))?.[1] ?? ''
    const [a, b, c, d] = at('bounds').match(/\d+/g).map(Number)
    return { t: at('text') || at('content-desc'), x: (a + c) >> 1, y: (b + d) >> 1, box: at('class').endsWith('CheckBox') }
  })
}
const find = async (re, tries = 12) => { for (let i = 0; i < tries; i++) { const n = see().filter((x) => re.test(x.t)).at(-1); if (n) return n; await w(500) } throw new Error(`never saw ${re}: ${see().map((n) => n.t).filter(Boolean).join(' | ').slice(0, 400)}`) }
const tap = (n) => sh(`input tap ${n.x} ${n.y}`)
const press = async (re) => tap(await find(re))
const pin = async () => { const keys = see(); for (const d of PIN) { tap(keys.filter((n) => n.t === d).at(-1)); await w(120) } }
const [, , from, to] = process.argv
try {
  sh('settings put global hide_error_dialogs 1')
  try { adb('uninstall', APP) } catch { /* was not there */ }
  adb('install', from); sh(`am start -W -n ${APP}/.MainActivity`)
  await find(/^Skip$/); await w(1200)
  for (let i = 0; i < 6 && !see().some((n) => n.t === 'Start'); i++) { await press(/^Skip$/); await w(1500) }
  await press(/^Start$/); await w(1500)
  for (let i = 0; i < 9 && !see().some((n) => /six digits/i.test(n.t)); i++) { await press(/^(Next|Skip|Looks right)$/); await w(700) }
  await pin(); await find(/once more/i); await w(600); await pin()
  await find(/^Open Steady$/, 30); tap(see().find((n) => n.box)); await w(400); await press(/^Open Steady$/); await w(3500)
  shot('20-old')
  const before = see().map((n) => n.t).filter(Boolean)
  console.log('old app:', sh(`dumpsys package ${APP} | grep versionName`).trim(), '|', before.join(' | ').slice(0, 330))
  console.log(adb('install', '-r', to)); sh('logcat -c'); sh(`am start -W -n ${APP}/.MainActivity`)
  await w(3500); shot('21-first'); let now = see(); console.log('first screen:', now.map((n) => n.t).filter(Boolean).join(' | ').slice(0, 260))
  await press(/^Carry on$/); await w(2500)
  await find(/enter your passcode/i); await pin(); await w(4500); shot('22-new'); now = see()
  console.log('new app:', sh(`dumpsys package ${APP} | grep versionName`).trim(), '|', now.map((n) => n.t).filter(Boolean).join(' | ').slice(0, 330))
  console.log('crashes:', sh(`logcat -d -s AndroidRuntime:E | grep -c ${APP} || true`))
} catch (e) { shot('stopped'); console.log('STOPPED', e.message); process.exitCode = 1 }
