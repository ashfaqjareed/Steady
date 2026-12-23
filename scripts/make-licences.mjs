// Collects the licence of everything that ships inside Steady into public/licences.txt.
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'

const lock = JSON.parse(readFileSync('package-lock.json', 'utf8')).packages
const wanted = new Set()
const add = (name) => {
  if (wanted.has(name) || !lock[`node_modules/${name}`]) return
  wanted.add(name)
  Object.keys(lock[`node_modules/${name}`].dependencies ?? {}).forEach(add)
}
Object.keys(lock[''].dependencies).forEach(add)

const parts = [...wanted].sort().map((name) => {
  const dir = `node_modules/${name}`
  const file = existsSync(dir) && readdirSync(dir).find((f) => /^licen[cs]e/i.test(f))
  const text = file ? readFileSync(`${dir}/${file}`, 'utf8').replace(/\r/g, '').trim() : `Licence: ${lock[dir].license}`
  return `${name} ${lock[dir].version}\n\n${text}`
})
const head = 'Steady is built with the work of other people. These are their licences.\n\nThe Android app also contains AndroidX and Apache Cordova, used under the Apache License 2.0:\nhttps://www.apache.org/licenses/LICENSE-2.0'
writeFileSync('public/licences.txt', [head, ...parts].join(`\n\n${'-'.repeat(60)}\n\n`) + '\n')
console.log(`licences.txt: ${parts.length} packages`)
