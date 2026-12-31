// Builds what the phone rehearsal needs: an "installed" app, updates for it, and forgeries.
//   node tests/phone/build.mjs
// Everything lands in shots/phone, which Git ignores. Nothing here can reach a real phone:
// it is signed with a throwaway key and listens to this computer only.
import { exec, execSync } from 'node:child_process'
import { generateKeyPairSync } from 'node:crypto'
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { promisify } from 'node:util'
import { codeOf, publicOf, zipFolder } from '../../scripts/ota.mjs'

const OUT = 'shots/phone', SRC = 'android/app/src/rehearsal'
const [, , from = '3.1.0', web = '3.1.1', app = '3.2.0'] = process.argv.filter((a) => !a.startsWith('--'))
mkdirSync(OUT, { recursive: true })
const env = { ...process.env, ANDROID_HOME: `${homedir()}/AppData/Local/Android/Sdk` }
const MS = 'C:/Program Files/Microsoft'
env.JAVA_HOME = `${MS}/${readdirSync(MS).filter((d) => d.startsWith('jdk-21')).at(-1)}`

if (!existsSync(`${OUT}/key.pem`)) {
  writeFileSync(`${OUT}/key.pem`, generateKeyPairSync('ec', { namedCurve: 'P-256' }).privateKey.export({ type: 'pkcs8', format: 'pem' }))
}
const { createPrivateKey } = await import('node:crypto')
writeFileSync(`${SRC}/res/values/updates.xml`, `<?xml version="1.0" encoding="utf-8"?>
<resources>
    <string name="update_home" translatable="false">http://10.0.2.2:4180</string>
    <string name="update_key" translatable="false">${publicOf(createPrivateKey(readFileSync(`${OUT}/key.pem`)))}</string>
</resources>
`)
const run = promisify(exec)
const screens = async (v) => {
  await run(`npx vite build --logLevel error --outDir ${OUT}/web-${v} --emptyOutDir`, { env: { ...env, STEADY_VERSION: v } })
  for (const d of ['download', 'ota']) rmSync(`${OUT}/web-${v}/${d}`, { recursive: true, force: true })
}
const apk = (v) => {
  rmSync(`${SRC}/assets`, { recursive: true, force: true })
  cpSync(`${OUT}/web-${v}`, `${SRC}/assets/public`, { recursive: true })
  execSync(process.platform === 'win32' ? '.\\gradlew.bat -q --parallel --build-cache assembleRehearsal' : './gradlew -q assembleRehearsal', { cwd: 'android', stdio: 'inherit', env: { ...env, STEADY_VERSION: v } })
  cpSync('android/app/build/outputs/apk/rehearsal/app-rehearsal.apk', `${OUT}/${v}.apk`)
}
// --native: the screens did not change, only the Android half.
if (!process.argv.includes('--native')) await Promise.all([from, web, app].map(screens))
writeFileSync(`${OUT}/${codeOf(web)}.zip`, zipFolder(`${OUT}/web-${web}`))
// --one: only the newest app, for looking at the widgets.
if (!process.argv.includes('--one')) apk(from)
apk(app)
console.log('Built', readdirSync(OUT).join(', '))
