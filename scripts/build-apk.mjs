// Builds the signed Android app and puts it where the website serves it.
//   npm run apk
// Needs JDK 21, the Android SDK, and android/app/keystore.properties (never committed).
import { execSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'

const run = (cmd, cwd = '.') => execSync(cmd, { cwd, stdio: 'inherit', env })
const env = { ...process.env }
env.JAVA_HOME ??= 'C:\\Program Files\\Microsoft\\jdk-21.0.13.103-hotspot'
env.ANDROID_HOME ??= `${homedir()}/AppData/Local/Android/Sdk`

if (!existsSync('android/app/keystore.properties')) {
  console.error('No android/app/keystore.properties, so the app cannot be signed. Restore it from your backup.')
  process.exit(1)
}
run('npm run build')
rmSync('dist/download', { recursive: true, force: true }) // the app must not carry a copy of itself
run('npx cap sync android')
run(process.platform === 'win32' ? '.\\gradlew.bat assembleRelease' : './gradlew assembleRelease', 'android')

const apk = 'android/app/build/outputs/apk/release/app-release.apk'
mkdirSync('public/download', { recursive: true })
copyFileSync(apk, 'public/download/steady.apk')
const sha = createHash('sha256').update(readFileSync(apk)).digest('hex')
writeFileSync('public/download/steady.apk.sha256', `${sha}  steady.apk\n`)
console.log(`steady.apk  ${(statSync(apk).size / 1048576).toFixed(1)} MB  sha256 ${sha}`)
