// Builds the signed Android app, checks it, and puts it where the website serves it.
//   npm run apk
// Needs JDK 21, the Android SDK, and android/app/keystore.properties (never committed).
import { execFileSync, execSync } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { APP, codeOf, nativeHash, nextSeq, openNote, saveNote, sha256 as hash, updateKey, zipFolder } from './ota.mjs'

// The public fingerprint of Steady's signing key. Phones refuse an update signed by any other.
const KEY = '83b75c5beb1373598171d38d3c853ff300eaf289a88facc3bd20efa102fcec98'
const PERMISSIONS = ['INTERNET', 'VIBRATE', 'HIDE_OVERLAY_WINDOWS', 'RECEIVE_BOOT_COMPLETED', 'WAKE_LOCK', 'POST_NOTIFICATIONS', 'REQUEST_INSTALL_PACKAGES', 'DYNAMIC_RECEIVER_NOT_EXPORTED_PERMISSION']
const HOME = 'https://steady-habits-ten.vercel.app'

const stop = (why) => { console.error(`\nSTOPPED: ${why}`); process.exit(1) }
const env = { ...process.env }
const MS = 'C:/Program Files/Microsoft'
const jdk = existsSync(MS) && readdirSync(MS).filter((d) => d.startsWith('jdk-21')).at(-1)
if (jdk) env.JAVA_HOME = `${MS}/${jdk}`
env.ANDROID_HOME ??= `${homedir()}/AppData/Local/Android/Sdk`
const run = (cmd, cwd = '.') => execSync(cmd, { cwd, stdio: 'inherit', env })

if (!existsSync('android/app/keystore.properties') || !existsSync('android/steady-release.jks')) {
  stop('the signing key is missing. Put it back with Steady Keys.cmd (part 9 of HOW-TO-RELEASE.md).')
}
if (!env.JAVA_HOME || !existsSync(env.JAVA_HOME)) stop('Java 21 was not found. See part 8 of HOW-TO-RELEASE.md.')
if (!existsSync(`${env.ANDROID_HOME}/build-tools`)) stop(`the Android SDK was not found at ${env.ANDROID_HOME}. See part 8 of HOW-TO-RELEASE.md.`)

let updates
try { updates = updateKey() } catch (e) { stop(e.message) }
if (!readFileSync('android/app/src/main/res/values/updates.xml', 'utf8').includes(`>${HOME}<`)) stop('the app would look for updates at the wrong address.')
const published = (f) => { try { return execFileSync('git', ['show', `HEAD:${f}`], { encoding: 'utf8', stdio: 'pipe' }) } catch { return null } }

run('node scripts/make-licences.mjs')
run('npm run build')
for (const d of ['download', 'ota']) rmSync(`dist/${d}`, { recursive: true, force: true }) // the app must not carry a copy of itself
const screens = zipFolder('dist')
run('npx cap sync android')
run(process.platform === 'win32' ? '.\\gradlew.bat assembleRelease' : './gradlew assembleRelease', 'android')

/* ---------- look at what came out before anyone can download it ---------- */
const apk = 'android/app/build/outputs/apk/release/app-release.apk'
if (!existsSync(apk)) stop('the build made no signed app.')
const tools = `${env.ANDROID_HOME}/build-tools/${readdirSync(`${env.ANDROID_HOME}/build-tools`).sort((a, b) => a.localeCompare(b, 'en', { numeric: true })).at(-1)}`
const signed = execFileSync(`${env.JAVA_HOME}/bin/java`, ['-jar', `${tools}/lib/apksigner.jar`, 'verify', '--verbose', '--print-certs', apk], { encoding: 'utf8' })
if (!signed.includes(KEY)) stop('the app was signed with a different key. Phones that have Steady would refuse the update.')
const info = execFileSync(`${tools}/aapt2`, ['dump', 'badging', apk], { encoding: 'utf8' })
const { version } = JSON.parse(readFileSync('package.json', 'utf8'))
const code = Number(info.match(/versionCode='(\d+)'/)[1])
if (!info.includes(`versionName='${version}'`)) stop(`the app does not say it is version ${version}.`)
if (info.includes('application-debuggable')) stop('this is a debug build.')
const extra = [...info.matchAll(/uses-permission: name='([^']+)'/g)].map((m) => m[1].split('.').at(-1)).filter((p) => !PERMISSIONS.includes(p))
if (extra.length) stop(`the app now asks for permissions it never needed: ${extra.join(', ')}.`)

const out = 'public/download'
const old = JSON.parse(published(`${out}/latest.json`) ?? 'null') // what is published, not what was last built
if (old && code < old.code) stop(`version ${version} is older than the published ${old.version}. Phones would refuse it.`)

mkdirSync(out, { recursive: true })
copyFileSync(apk, `${out}/steady.apk`)
const file = readFileSync(apk)
const sha256 = hash(file)
writeFileSync(`${out}/steady.apk.sha256`, `${sha256}  steady.apk\n`)
// The NorthStarDevs page reads this, so it always shows the version people will really get.
writeFileSync(`${out}/latest.json`, JSON.stringify({
  version, code, size: `${(file.length / 1e6).toFixed(1)} MB`, android: '8.0',
  date: new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }), sha256,
}, null, 2) + '\n')
/* ---------- the signed note that tells phones about it ---------- */
const before = published('public/ota/manifest.json')
const last = before && openNote(before, updates)
const native = nativeHash()
// Screens alone are enough for every phone whose Android half is still the same.
const minNative = last?.native === native ? last.web.minNative : code
mkdirSync('public/ota', { recursive: true })
writeFileSync('public/ota/web.zip', screens)
saveNote({
  app: APP, seq: nextSeq(last), ...(last?.home ? { home: last.home } : {}),
  news: (process.env.STEADY_NEWS ?? '').slice(0, 160), native,
  web: { version, code: codeOf(version), minNative, size: screens.length, sha256: hash(screens) },
  apk: { version, code, size: file.length, sha256 },
  // Maintenance is over once there is something new. A move stays until it is taken down.
  notice: last?.notice?.kind === 'moved' ? last.notice : null,
}, updates)
console.log(minNative === code
  ? '\nThe Android half changed, so phones will install the whole app: one tap, then Android asks once.'
  : '\nOnly the screens changed, so phones will update in place: one tap.')
console.log(`\nChecked: Steady ${version} (${code}), signed with the right key.\nsha256 ${sha256}`)
