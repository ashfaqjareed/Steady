// Attacks and rehearses updates on a real Android, driven from here.
//   node tests/phone/build.mjs   then   node tests/phone/site.mjs   then   node tests/phone/run.mjs
// Uses the emulator only, never a phone that is plugged in.
import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'

const ADB = `${homedir()}/AppData/Local/Android/Sdk/platform-tools/adb.exe`, APP = 'com.steady.habits', OUT = 'shots/phone/out', PIN = '482915'
mkdirSync(OUT, { recursive: true })
const adb = (...a) => execFileSync(ADB, ['-e', ...a], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 1e8 }).trim()
const sh = (c) => adb('shell', c)
const w = (ms) => new Promise((r) => setTimeout(r, ms))
const site = (p) => fetch(`http://localhost:4180/${p}`).then((r) => r.text())
export const shot = (n) => writeFileSync(`${OUT}/${n}.png`, execFileSync(ADB, ['-e', 'exec-out', 'screencap', '-p'], { maxBuffer: 1e8 }))
let bad = 0
const ok = (name, yes, more = '') => { if (!yes) bad++; console.log(`${yes ? 'ok  ' : 'FAIL'}  ${name}${more ? `  (${more})` : ''}`) }

let ws, id = 0
const wait = new Map()
export async function open() {
  sh(`am start -W -n ${APP}/.MainActivity`)
  for (let i = 0; i < 40; i++) {
    await w(400)
    try {
      const pid = sh(`pidof ${APP}`)
      adb('forward', 'tcp:9333', `localabstract:webview_devtools_remote_${pid}`)
      const t = (await (await fetch('http://127.0.0.1:9333/json')).json()).find((x) => x.type === 'page' && x.url.startsWith('http'))
      if (!t) continue
      ws?.close()
      ws = new WebSocket(t.webSocketDebuggerUrl)
      await new Promise((r, j) => { ws.onopen = r; ws.onerror = j })
      ws.onmessage = (e) => { const m = JSON.parse(e.data); wait.get(m.id)?.(m) }
      await js(readFileSync('tests/phone/page.js', 'utf8') + ';1')
      return
    } catch { /* not up yet */ }
  }
  throw new Error('the app did not open')
}
const cdp = (method, params = {}, ms = 45_000) => new Promise((r, j) => { const i = ++id; const t = setTimeout(() => j(new Error('no answer')), ms); wait.set(i, (m) => { clearTimeout(t); r(m) }); ws.send(JSON.stringify({ id: i, method, params })) })
export const js = async (x) => {
  const r = await cdp('Runtime.evaluate', { expression: `(async()=>{${x}})()`, awaitPromise: true, returnByValue: true, userGesture: true })
  if (r.result.exceptionDetails) throw new Error(r.result.exceptionDetails.exception.description?.slice(0, 300))
  return r.result.result.value
}
const close = () => sh(`am force-stop ${APP}`)
/** The version of the screens that are running. */
const running = () => js('return (await Capacitor.Plugins.Updates.ready()).web')
const unlock = () => js(`await until(()=>document.querySelector('.lock-deck'),15000);await w(1500);await pin('${PIN}');await until(()=>document.querySelector('.hero'),30000);await w(1200)`)
const habits = () => js("return document.querySelectorAll('.c-today .today-row').length+' '+localStorage.length")
const tapText = async (re) => {
  sh('uiautomator dump /sdcard/u.xml')
  const x = sh('cat /sdcard/u.xml'), m = [...x.matchAll(/<node [^>]*>/g)].map((n) => n[0]).find((n) => re.test(n.match(/ text="([^"]*)"/)?.[1] ?? '') && !/class="android.webkit/.test(n))
  if (!m) return false
  const [a, b, c, d] = m.match(/bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/).slice(1).map(Number)
  sh(`input tap ${(a + c) >> 1} ${(b + d) >> 1}`)
  return true
}

const PARTS = {
  async setup() {
    await site('_/none')
    // A slow emulator complains about its own status bar. That is not about Steady.
    sh('settings put global hide_error_dialogs 1')
    sh('am broadcast -a android.intent.action.CLOSE_SYSTEM_DIALOGS')
    try { adb('uninstall', APP) } catch { /* was not there */ }
    adb('install', 'shots/phone/3.1.0.apk')
    await open()
    await js(`await until(()=>b('Skip'),15000);await w(1500);await tap('Skip');await until(()=>b('I already use Steady'));await w(900);await tap('Start');const T=()=>[...document.querySelectorAll('.su-title')].map(x=>x.textContent).join();for(let i=0;i<9&&!/six digits/.test(T());i++){(b('Next')||b('Looks right')||[...document.querySelectorAll('.su-next')].at(-1))?.click();await w(900)}await pin('${PIN}');await ttl('Once more');await w(300);await pin('${PIN}')`)
    await js(`await until(()=>b('Open Steady'),30000);document.querySelector('.su-panel input[type=checkbox]').click();await tap('Open Steady');await until(()=>document.querySelector('.hero'));await w(1500);document.querySelector('.c-today .today-row').click();await w(1500)`)
    ok('a fresh install works', (await running()) === 30100, await habits())
    shot('01-today')
  },
  async attack() {
    await open(); await js("await until(()=>document.querySelector('.lock-deck,.hero'),15000)")
    // Asking for a file or a start without a checked note must do nothing.
    const cases = JSON.parse(await site('_cases')).filter((c) => c.startsWith('x-'))
    for (const c of cases) {
      await site(`_/${c}`)
      const kind = c === 'x-oldapk' ? 'apk' : 'web'
      const r = await js(`const U=Capacitor.Plugins.Updates,o=[];for(const [n,f] of [['check',()=>U.check()],['fetch',()=>U.fetch({kind:'${kind}'})],['${kind === 'apk' ? 'install' : 'start'}',()=>U.${kind === 'apk' ? 'install' : 'start'}()]]){try{await Promise.race([f(),new Promise((_,j)=>setTimeout(()=>j(Error('slow')),20000))]);o.push(n+' ACCEPTED')}catch(e){o.push(n+': '+e.message)}}return o`)
      await w(400)
      const stopped = !r[1].includes('ACCEPTED') && !r[2].includes('ACCEPTED')
      ok(`${c}: refused`, stopped && (await running()) === 30100, r.join(' | '))
    }
    ok('nothing was planted outside its folder', !/planted/.test(sh(`run-as ${APP} find . -name "planted*"`)))
    const files = sh(`run-as ${APP} sh -c "ls files; ls files/updates files/versions 2>/dev/null; ls cache"`)
    console.log('      left behind:', files.replace(/\n/g, ' '))
    const seen = JSON.parse(await site('_seen'))
    ok('it only asks for its own files', seen.every((s) => ['/ota/manifest.json', '/ota/web.zip', '/download/steady.apk'].includes(s.path)), [...new Set(seen.map((s) => s.path))].join(' '))
    console.log('      what the website learns:', JSON.stringify(seen[0].headers))
    close(); await open(); await unlock(); ok('it still opens, with everything in it', true, await habits())
  },
  async good() {
    const before = await habits()
    await site('_/good'); close(); await open()
    await js("await until(()=>document.querySelector('.up-bar'),20000);await w(1300)"); shot('02-lock-bar')
    await unlock(); await w(500); shot('03-bar')
    await js("b('Update').click();await w(1400)"); shot('04-updating')
    await w(4500); await open()
    await js("await until(()=>document.querySelector('.is-new'),20000);await w(1200)"); shot('05-new')
    const r = await js('return (await Capacitor.Plugins.Updates.ready())')
    ok('one tap puts the new screens in place', r.web === 30101, JSON.stringify(r))
    ok('it says so in words', /3\.1\.1/.test(await js("return document.querySelector('.is-new').innerText")))
    await js("await tap('Carry on')"); await unlock(); ok('the habits are still there', (await habits()).split(' ')[0] === before.split(' ')[0], await habits())
    close(); await open(); ok('it stays after closing', (await running()) === 30101)
    ok('it says it once', !(await js("await w(4000);return !!document.querySelector('.is-new')")))
  },
  async dead() {
    await site('_/dead'); await open()
    const start = await js("const U=Capacitor.Plugins.Updates;await U.check();await U.fetch({kind:'web'});setTimeout(()=>U.start(),300);return 'started'").catch((e) => e.message)
    await w(6000); shot('06-dead')
    await w(27_000); await open()
    ok('a version that never starts is put back by itself', (await running()) === 30101, start)
    await js("await until(()=>document.querySelector('.lock-deck'),15000)")
    const again = await js("const U=Capacitor.Plugins.Updates;try{await U.check();await U.fetch({kind:'web'});await U.start();return 'ACCEPTED'}catch(e){return e.message}")
    await w(1500); ok('and is not taken again', again !== 'ACCEPTED', again)
    close(); await open(); await unlock(); ok('it opens as before', (await running()) === 30101, await habits())
  },
  async messages() {
    await site('_/fix'); close(); await open(); await js("await until(()=>document.querySelector('.is-fix'),20000);await w(900)"); shot('07-fix')
    await js("await tap('Open Steady anyway')"); await unlock(); ok('maintenance does not lock anybody out', true)
    await site('_/moved'); close(); await open(); await unlock(); await js("await until(()=>document.querySelector('.is-move'),20000);await w(900)"); shot('08-moved')
    ok('the move points to Google Play', /^https:\/\/play\.google\.com/.test(await js("return document.querySelector('.up-second').href")))
    await js("await tap('Later')")
  },
  async apk() {
    await site('_/apk'); close(); await open(); await unlock()
    const before = await habits()
    await js("await until(()=>document.querySelector('.up-bar'),20000);b('Update').click();await until(()=>/One OK|Tap Update/.test(document.querySelector('.up-big')?.textContent),40000);await w(700)"); shot('09-permit')
    ok('Android has not allowed it yet, and Steady says what to do', /One OK/.test(await js("return document.querySelector('.up-big').textContent")))
    await js("b('Open that setting').click()"); await w(2500); shot('10-setting')
    sh(`appops set ${APP} REQUEST_INSTALL_PACKAGES allow`)
    sh('input keyevent BACK'); await w(4000); shot('11-confirm')
    ok('Android asks the person', await tapText(/^(update|install)$/i))
    let v = ''
    for (let i = 0; i < 30 && v !== '3.2.0'; i++) { await w(1000); v = sh(`dumpsys package ${APP} | grep versionName`).trim().split('=')[1] }
    await w(1500); shot('12-installed'); ok('the whole app was replaced', v === '3.2.0', v)
    await open(); await js("await until(()=>document.querySelector('.is-new'),20000);await w(1000)"); shot('13-new-app')
    await js("await tap('Carry on')"); await unlock()
    ok('it uses the screens inside the new app, not the older ones it had fetched', (await running()) === 30200)
    ok('the habits came along', (await habits()).split(' ')[0] === before.split(' ')[0], await habits())
  },
  async pin() { // the newest app, with every widget really placed on the home screen
    adb('install', '-r', 'shots/phone/3.2.0.apk'); await open(); await js("await until(()=>document.querySelector('.is-new,.lock-deck'),20000);await w(800);b('Carry on')?.click()"); await unlock()
    for (const id of ['today', 'run', 'shappo', 'week', 'month']) {
      const asked = await js(`return (await Capacitor.Plugins.Updates.pin({ widget: '${id}' })).ok`)
      let done = false
      for (let i = 0; i < 6 && !done; i++) { await w(900); done = await tapText(/^add( to home screen| automatically)?$/i) }
      ok(`${id} can be added with one tap`, done, asked ? '' : 'this home screen does not take widgets from apps')
      await w(900)
    }
    sh('input keyevent HOME'); await w(2500); shot('14-home')
    sh('input swipe 900 900 100 900 200'); await w(1500); shot('15-home')
    ok('Android holds all five', (sh('dumpsys appwidget').match(/provider=ProviderId\{[^}]*com.steady.habits/g) ?? []).length >= 5)
  },
  async widgets() {
    const days = Array.from({ length: 182 }, (_, i) => (i % 7 === 6 ? -1 : i < 70 ? [0, 100, 50][i % 3] : [100, 100, 67, 100, 33, 100][i % 6])); days[181] = 67
    const at = new Date(), day = sh('date +%Y-%m-%d')
    const note = (o) => JSON.stringify({ done: 4, total: 6, streak: 34, pct: 67, at: +at, day, best: 51, days, accent: '#d4f64d', outfit: 1, ...o })
    const run = (tag, n) => sh(`am broadcast -n ${APP}/.Gallery --es tag ${tag} --es note '${n}'`)
    run('full', note({})); run('done', note({ done: 6, days: days.with(181, 100), accent: '#ff9d7d', outfit: 0 })); run('none', ''); run('old', note({ day: '2020-01-01' })); run('junk', '{"days":"x","total":-5,"streak":99999,"accent":"red"}')
    for (let i = 0; i < 40 && sh(`run-as ${APP} ls files/gallery`).split('.done').length < 6; i++) await w(2000)
    writeFileSync('shots/phone/gallery.tar', execFileSync(ADB, ['-e', 'exec-out', 'run-as', APP, 'tar', 'c', '-C', 'files', 'gallery'], { maxBuffer: 1e9 }))
    const n = sh(`run-as ${APP} ls files/gallery`); ok('every widget draws at every size', ['full', 'done', 'none', 'old', 'junk'].every((t) => n.includes(`${t}.done`)), `${n.split('\n').length} pictures`)
  },
}
const want = process.argv.slice(2)
try { for (const [n, f] of Object.entries(PARTS)) if (!want.length || want.includes(n)) { if (want.length && !['setup', 'widgets', 'pin'].includes(n)) { await open() } console.log(`\n${n}`); await f() } } catch (e) { bad++; console.log('STOPPED', e.message); try { shot('stopped') } catch { /* no phone */ } }
console.log(bad ? `\n${bad} failed` : '\nall passed')
process.exit(bad ? 1 : 0)
