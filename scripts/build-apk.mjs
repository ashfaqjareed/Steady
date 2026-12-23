// Builds the signed Android app, checks it, and puts it where the website serves it.
//   npm run apk
// Needs JDK 21, the Android SDK, and android/app/keystore.properties (never committed).
import { execFileSync, execSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'

// The public fingerprint of Steady's signing key. Phones refuse an update signed by any other.
const KEY = '83b75c5beb1373598171d38d3c853ff300eaf289a88facc3bd20efa102fcec98'
const PERMISSIONS = ['INTERNET', 'VIBRATE', 'HIDE_OVERLAY_WINDOWS', 'RECEIVE_BOOT_COMPLETED', 'WAKE_LOCK', 'POST_NOTIFICATIONS', 'DYNAMIC_RECEIVER_NOT_EXPORTED_PERMISSION']

const stop = (why) => { console.error(`\nSTOPPED: ${why}`); process.exit(1) }
const env = { ...process.env }
const MS = 'C:/Program Files/Microsoft'
const jdk = existsSync(MS) && readdirSync(MS).filter((d) => d.startsWith('jdk-21')).at(-1)
if (jdk) env.JAVA_HOME = `${MS}/${jdk}`
env.ANDROID_HOME ??= `${homedir()}/AppData/Local/Android/Sdk`
const run = (cmd, cwd = '.') => execSync(cmd, { cwd, stdio: 'inherit', env })

if (!existsSync('android/app/keystore.properties') || !existsSync('android/steady-release.jks')) {
  stop('the signing key is missing. Restore android/steady-release.jks and android/app/keystore.properties from your backup.')
}
if (!env.JAVA_HOME || !existsSync(env.JAVA_HOME)) stop('Java 21 was not found. See part 7 of HOW-TO-RELEASE.md.')
if (!existsSync(`${env.ANDROID_HOME}/build-tools`)) stop(`the Android SDK was not found at ${env.ANDROID_HOME}. See part 7 of HOW-TO-RELEASE.md.`)

run('node scripts/make-licences.mjs')
run('npm run build')
rmSync('dist/download', { recursive: true, force: true }) // the app must not carry a copy of itself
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
let old = null // what is published, not what was last built
try { old = JSON.parse(execFileSync('git', ['show', `HEAD:${out}/latest.json`], { encoding: 'utf8', stdio: 'pipe' })) } catch { /* nothing yet */ }
if (old && code < old.code) stop(`version ${version} is older than the published ${old.version}. Phones would refuse it.`)

mkdirSync(out, { recursive: true })
copyFileSync(apk, `${out}/steady.apk`)
const file = readFileSync(apk)
const sha256 = createHash('sha256').update(file).digest('hex')
writeFileSync(`${out}/steady.apk.sha256`, `${sha256}  steady.apk\n`)
// The NorthStarDevs page reads this, so it always shows the version people will really get.
writeFileSync(`${out}/latest.json`, JSON.stringify({
  version, code, size: `${(file.length / 1e6).toFixed(1)} MB`, android: '8.0',
  date: new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }), sha256,
}, null, 2) + '\n')
console.log(`\nChecked: Steady ${version} (${code}), signed with the right key.\nsha256 ${sha256}`)
