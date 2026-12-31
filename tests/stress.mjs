// Attacks the parts that hold people's data. Run with: npm test
import assert from 'node:assert/strict'
import { generateKeyPairSync } from 'node:crypto'
import { performance } from 'node:perf_hooks'
import { createServer } from 'vite'

const store = new Map()
globalThis.localStorage = {
  getItem: (k) => store.get(k) ?? null, setItem: (k, v) => void store.set(k, String(v)), removeItem: (k) => void store.delete(k),
}
globalThis.window ??= globalThis
const vite = await createServer({ server: { middlewareMode: true }, appType: 'custom', logLevel: 'error', optimizeDeps: { noDiscovery: true } })
const load = (f) => vite.ssrLoadModule(`/src/lib/${f}.ts`)
const [model, bot, vault, widget, stats, updates, files] = await Promise.all(['model', 'assistant', 'vault', 'widget', 'stats', 'updates', 'datafile'].map(load))
const ota = await import('../scripts/ota.mjs')
const keys = await import('../scripts/keys.mjs')

let passed = 0
const test = async (name, fn) => {
  const t = performance.now()
  try { await fn(); passed++; console.log(`ok    ${name} (${Math.round(performance.now() - t)} ms)`) }
  catch (e) { process.exitCode = 1; console.log(`FAIL  ${name}\n      ${e.message}`) }
}
// Repeatable randomness, so a failure can be run again.
let seed = 20261222
const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32)
const int = (n) => Math.floor(rnd() * n)
const pick = (a) => a[int(a.length)]

const sound = (d) => {
  assert.equal(d.v, 3)
  assert.ok(d.habits.length <= model.MAX_STORED && d.habits.filter((h) => !h.archived).length <= model.MAX_HABITS && d.tasks.length <= model.MAX_TASKS)
  assert.equal(new Set(d.habits.map((h) => h.id)).size, d.habits.length)
  assert.equal(new Set(d.tasks.map((t) => t.id)).size, d.tasks.length)
  for (const h of d.habits) assert.ok(h.name.length <= model.MAX_NAME && h.days.length && model.HABIT_ICONS.includes(h.icon), 'habit')
  for (const t of d.tasks) assert.ok(t.text && t.text.length <= model.MAX_TASK_TEXT, 'task')
  const ids = new Set(d.habits.map((h) => h.id))
  for (const [k, v] of Object.entries(d.logs)) assert.ok(/^\d{4}-\d\d-\d\d$/.test(k) && v.every((i) => ids.has(i)), 'log')
  assert.ok(!d.profile.avatar || d.profile.avatar.startsWith('data:image/') || [...d.profile.avatar].length <= 2, 'avatar')
}

await test('a hostile backup cannot smuggle anything in', () => {
  const evil = JSON.parse(`{"__proto__":{"admin":true},"constructor":{"prototype":{"admin":true}},
    "habits":[{"id":"__proto__","name":"<script>alert(1)</script>","icon":"<img src=x>","days":[99,-1,"x"]},{"id":"a b","name":"x"},null,7,[]],
    "logs":{"__proto__":["x"],"2026-99-99":["a"],"nope":["a"]},"profile":{"name":{},"avatar":"https://evil.example/track.png"},
    "tasks":[{"text":"ok","day":"2026-02-31x","time":"99:99"},{"text":{}},{"text":"   "}],"settings":{"autoLock":1e9,"accent":"url(//evil)","outfit":"__proto__"}}`)
  const d = model.normalize(evil)
  sound(d)
  assert.equal({}.admin, undefined)
  assert.equal(d.profile.avatar, null)
  assert.equal(d.tasks.length, 1)
  assert.equal(d.tasks[0].time, null)
  assert.ok([1, 5, 15, 30].includes(d.settings.autoLock))
  for (const a of ['data:image/svg+xml;base64,AAAA', 'data:text/html;base64,AAAA', 'javascript:alert(1)', '//evil']) {
    assert.equal(model.normalize({ profile: { avatar: a } }).profile.avatar, null, a)
  }
})

await test('an enormous backup is cut to size quickly', () => {
  const big = { habits: Array.from({ length: 20_000 }, (_, i) => ({ id: `h${i}`, name: 'n'.repeat(5000) })), tasks: Array.from({ length: 20_000 }, (_, i) => ({ id: `t${i}`, text: 't'.repeat(5000) })) }
  const t = performance.now()
  sound(model.normalize(big))
  assert.ok(performance.now() - t < 1500, 'took too long')
})

await test('archived habits and their history survive being saved', () => {
  const habits = Array.from({ length: 90 }, (_, i) => ({ id: `h${i}`, name: `H${i}`, archived: i < 50 }))
  const d = model.normalize({ habits, logs: { '2026-12-01': habits.map((h) => h.id) } })
  assert.equal(d.habits.length, 90)
  assert.equal(d.logs['2026-12-01'].length, 90)
})

await test('5,000 random backups all come out sound, and stay the same when saved again', () => {
  const junk = () => pick([null, undefined, 0, -1, 1e308, NaN, '', 'x', '2026-12-22', '08:30', '\u0000', '\u202e', true, [], {}, 'data:image/png;base64,AA', () => 0])
  const any = (n) => (n <= 0 || rnd() < 0.4 ? junk() : rnd() < 0.5 ? Array.from({ length: int(4) }, () => any(n - 1))
    : Object.fromEntries(['id', 'name', 'text', 'days', 'icon', 'created', 'day', 'time', 'done', '2026-12-01', 'avatar', 'v'].filter(() => rnd() < 0.4).map((k) => [k, any(n - 1)])))
  for (let i = 0; i < 5000; i++) {
    const d = model.normalize({ habits: any(3), logs: any(3), tasks: any(3), profile: any(2), settings: any(2), onboarding: any(2), warmups: any(2) })
    sound(d)
    assert.deepEqual(model.normalize(JSON.parse(JSON.stringify(d))), d)
  }
})

const now = new Date(2026, 11, 22, 10, 0) // a Tuesday
const base = () => model.normalize({ habits: [{ id: 'w', name: 'Drink 2L water', created: '2026-12-01' }, { id: 'r', name: 'Read 20 pages', created: '2026-12-01' }], tasks: [{ id: 't', text: 'Buy milk' }], profile: { name: 'Samantha' } })
await test('Shappo writes down what was meant', () => {
  const after = (s) => { const r = bot.interpret(s, base(), now); return r.apply ? r.apply(base()) : null }
  const last = (s) => after(s).tasks.at(-1)
  assert.deepEqual([last('Call mum tomorrow at 5pm')].map((t) => [t.text, t.day, t.time]), [['Call mum', '2026-12-23', '17:00']])
  assert.deepEqual([last('dentist on friday at 9:30am')].map((t) => [t.text, t.day, t.time]), [['Dentist', '2026-12-25', '09:30']])
  assert.equal(after('Stretch every monday and thursday').habits.at(-1).days.join(), '1,4')
  assert.ok(after('done water').logs['2026-12-22'].includes('w'))
  assert.equal(bot.interpret('what is the capital of France?', base(), now).apply, undefined)
})

await test('20,000 random sentences never break him or the limits', () => {
  const bits = ['done', 'read', 'every', 'day', 'monday', 'at', '5', '25:99', 'pm', 'tomorrow', 'in', '999', 'weeks', 'remove', 'undo', 'what', 'left', '<b>', "'", '\\', '((((', '\u202e', '🙂', 'a'.repeat(300), '%', 'and', ',', 'milk', 'add', 'habit', 'forget']
  let d = base()
  for (let i = 0; i < 20_000; i++) {
    const r = bot.interpret(Array.from({ length: int(9) }, () => pick(bits)).join(' '), d, now)
    assert.ok(typeof r.say === 'string' && r.say)
    if (r.apply) d = r.apply(d)
    if (i % 500 === 0) sound(model.normalize(d))
    assert.ok(d.habits.length <= model.MAX_HABITS && d.tasks.length <= model.MAX_TASKS, `limit at ${i}`)
  }
  assert.deepEqual(model.normalize(JSON.parse(JSON.stringify(d))), d)
})

await test('no sentence can be written to freeze him', () => {
  for (const s of ['every mon and '.repeat(5000), 'at '.repeat(50_000), ' '.repeat(200_000), '1'.repeat(100_000), 'mon,'.repeat(20_000), 'a '.repeat(90_000)]) {
    const t = performance.now(); bot.interpret(s, base(), now)
    assert.ok(performance.now() - t < 60, `${s.slice(0, 14)} took ${performance.now() - t} ms`)
  }
})

await test('the widgets are told numbers only, never a name', () => {
  const d = base()
  d.logs = { '2026-12-22': ['w'], '2026-12-21': ['w', 'r'] }
  d.settings.outfit = 'cap'
  const s = widget.summarise(d, now), text = JSON.stringify(s)
  assert.deepEqual(Object.keys(s).sort(), ['accent', 'at', 'best', 'day', 'days', 'done', 'outfit', 'pct', 'streak', 'total'])
  for (const w of ['water', 'Read', 'milk', 'Samantha', 'Shappo']) assert.ok(!text.includes(w), w)
  assert.ok(s.days.length === 182 && s.days.every((n) => Number.isInteger(n) && n >= -1 && n <= 100))
  assert.deepEqual(s.days.slice(-3), [0, 100, 50])
  assert.equal(s.days[0], -1)
  assert.ok(/^#[0-9a-f]{6}$/.test(s.accent) && s.outfit === 2 && s.done === 1 && s.total === 2 && s.best === 2)
})

const goodNote = () => ({ web: { version: '3.1.1', code: 30101, minNative: 30100 }, apk: { version: '3.1.0', code: 30100 }, news: 'x', notice: null })
await test('an update is offered the right way, and never backwards', () => {
  const n = updates.parseNote(goodNote())
  const kind = (note, here, native) => updates.offerFrom(note, here, native)?.kind ?? null
  assert.equal(kind(n, 30100, { code: 30100, store: false }), 'web')
  assert.equal(kind(n, 30101, { code: 30100, store: false }), null)
  assert.equal(kind(n, 30200, { code: 30200, store: false }), null)
  assert.equal(kind(n, 30100, null), 'reload')
  const big = updates.parseNote({ ...goodNote(), web: { version: '3.2.0', code: 30200, minNative: 30200 }, apk: { version: '3.2.0', code: 30200 } })
  assert.equal(kind(big, 30101, { code: 30100, store: false }), 'apk')
  assert.equal(kind(big, 30101, { code: 30100, store: true }), 'store')
})

await test('a note cannot carry a bad link, a wrong number or a wall of text', () => {
  for (const bad of [null, 1, 'x', [], {}, { ...goodNote(), web: null }, { ...goodNote(), web: { version: '3.1.1', code: 99999999, minNative: 1 } }, { ...goodNote(), web: { version: '<b>', code: 1, minNative: 1 } }]) assert.equal(updates.parseNote(bad), null)
  const say = (o) => updates.parseNote({ ...goodNote(), notice: { kind: 'moved', id: 'a', title: 't', text: 'x', ...o } }).notice
  for (const l of ['javascript:alert(1)', 'http://x.com', 'intent://x', 'data:text/html,x', 'https://a:b@x.com', '//x', {}, 5]) assert.equal(say({ web: l }).web, null, String(l))
  assert.equal(say({ web: 'https://steady.app/' }).web, 'https://steady.app/')
  assert.equal(say({ kind: 'block' }), null)
  assert.ok(say({ title: 'T'.repeat(9999), text: 'x'.repeat(99999) }).text.length <= 400)
})

await test('a signed note opens with its own key only, and one changed letter breaks it', () => {
  const [a, b] = [0, 1].map(() => generateKeyPairSync('ec', { namedCurve: 'P-256' }).privateKey)
  const text = ota.signNote(goodNote(), a)
  assert.deepEqual(ota.openNote(text, a), goodNote())
  assert.throws(() => ota.openNote(text, b))
  const o = JSON.parse(text)
  assert.throws(() => ota.openNote(JSON.stringify({ ...o, payload: Buffer.from(JSON.stringify({ ...goodNote(), news: 'y' })).toString('base64') }), a))
  assert.ok(ota.nextSeq({ seq: 9e12 }) > 9e12)
})

await test('the backup of the signing keys opens with its password only', () => {
  const f = { 'android/steady-updates.pem': 'BEGIN PRIVATE' }, b = keys.lock(f, 'four odd words here')
  assert.deepEqual(keys.unlock(b, 'four odd words here'), f)
  assert.throws(() => keys.unlock(b, 'four odd words her'))
  for (const i of [0, 12, 30, 45, 60]) { const c = Buffer.from(b); c[i] ^= 1; assert.throws(() => keys.unlock(c, 'four odd words here'), String(i)) }
  assert.ok(!b.includes('PRIVATE'))
})

await test('a move is only shown to people it concerns', () => {
  const n = { android: 'https://p/', ios: null, web: 'https://w/' }
  assert.equal(updates.placeFor(n, true, false), 'https://p/')
  assert.equal(updates.placeFor({ ...n, android: null }, true, false), null, 'the app follows the website by itself')
  assert.equal(updates.placeFor(n, false, true), 'https://w/')
  assert.equal(updates.placeFor({ ...n, web: null }, false, true), null, 'no Google Play link for an iPhone')
})

await test('the data file: locked, unreadable without its password, and whole again with it', async () => {
  const d = base(), pass = 'three odd wörds'
  const text = await files.lockFile(d, pass)
  for (const w of ['water', 'milk', 'Samantha', pass]) assert.ok(!text.includes(w), w)
  const got = files.readFile(text)
  assert.equal(got.kind, 'locked')
  assert.deepEqual(await files.unlockFile(got.file, pass), d)
  assert.deepEqual(await files.unlockFile(got.file, pass.normalize('NFD')), d, 'the same letters typed on an iPhone')
  assert.equal(await files.unlockFile(got.file, 'three odd words'), null)
  const o = JSON.parse(text)
  assert.equal(await files.unlockFile({ ...o, ct: (o.ct[9] === 'A' ? 'B' : 'A') + o.ct.slice(1) }, pass), null)
  for (const iter of [1, 0, -5, 1e12, '600000', null]) assert.equal(files.readFile(JSON.stringify({ ...o, iter })).kind, 'bad', String(iter))
  for (const bad of ['', 'null', '[]', '{}', '<html>', '{"steady":"locked"}']) assert.equal(files.readFile(bad).kind, 'bad', bad)
  assert.deepEqual(files.readFile(JSON.stringify(d)).data, d, 'a file from before locks existed')
})

await test('the vault: nothing readable is stored, and only the right key opens it', async () => {
  const secret = base()
  const made = await vault.createVault('482915', secret)
  const text = () => [...store.values()].join('\n')
  for (const w of ['482915', 'water', 'milk', 'Samantha', 'Read 20', vault.canonicalRecovery(made.recovery)]) assert.ok(!text().includes(w), `found ${w} in storage`)
  assert.equal(await vault.unlockVault('482916'), null)
  assert.deepEqual((await vault.unlockVault('482915')).data, secret)
  assert.deepEqual((await vault.unlockWithRecovery(made.recovery.toLowerCase())).data, secret)
  assert.equal(await vault.unlockWithRecovery(vault.makeRecoveryCode()), null)
})

await test('the vault: a changed file is refused, not half-opened', async () => {
  const key = [...store.keys()].find((k) => k.includes('vault'))
  const good = store.get(key), o = JSON.parse(good)
  const flip = (b) => (b[8] === 'A' ? b.slice(0, 8) + 'B' : b.slice(0, 8) + 'A') + b.slice(9)
  store.set(key, JSON.stringify({ ...o, data: { ...o.data, ct: flip(o.data.ct) } }))
  assert.equal(await vault.unlockVault('482915').then((r) => r, () => null), null)
  for (const bad of ['', '{', 'null', '[]', '{"v":3}']) { store.set(key, bad); assert.equal(await vault.unlockVault('482915').then((r) => r, () => null), null, bad) }
  store.set(key, good)
  assert.ok(await vault.unlockVault('482915'))
})

await test('the vault: a new passcode kills the old one and the old recovery code', async () => {
  const { session, recovery } = await vault.createVault('482915', base())
  const next = await vault.resealPasscode(session, '739164')
  assert.equal(await vault.unlockVault('482915'), null)
  assert.equal(await vault.unlockWithRecovery(recovery), null)
  assert.ok(await vault.unlockVault('739164'))
  assert.ok(await vault.unlockWithRecovery(next))
})

await test('the vault: no two are alike, and every save uses a fresh nonce', async () => {
  const seen = new Set()
  const { session } = await vault.createVault('482915', base())
  const key = [...store.keys()].find((k) => k.includes('vault'))
  for (let i = 0; i < 300; i++) { await vault.saveVault(session, base()); seen.add(JSON.parse(store.get(key)).data.iv) }
  assert.equal(seen.size, 300)
  assert.equal(new Set(Array.from({ length: 5000 }, () => vault.makeRecoveryCode())).size, 5000)
})

await test('wrong tries make the wait grow, and it survives a restart', () => {
  vault.clearGuard()
  const waits = []
  for (let i = 0; i < 12; i++) waits.push(Math.max(0, vault.recordFail().until - Date.now()))
  assert.ok(waits[3] === 0 && waits[4] > 0, 'starts at five')
  assert.ok(waits[8] > waits[4] && waits[11] >= waits[8], 'grows')
  assert.equal(vault.readGuard().fails, 12)
  assert.ok(vault.readGuard().until > Date.now())
  vault.clearGuard()
})

await test('a wrong try costs a try even if the app is killed halfway, and moving the clock back is no help or trap', async () => {
  vault.clearGuard()
  const made = await vault.createVault('482915', base())
  const pending = vault.tryPasscode('111112') // not waited for: the app dies here
  assert.equal(vault.readGuard().fails, 1)
  assert.equal(await pending, null)
  for (let i = 0; i < 4; i++) await vault.tryPasscode('111112')
  assert.equal(await vault.tryPasscode('482915'), null, 'even the right code waits its turn')
  store.set('steady.guard.v1', JSON.stringify({ fails: 9, until: Date.now() + 9e9 }))
  assert.ok(vault.readGuard().until <= Date.now() + 3_600_000)
  store.set('steady.guard.v1', '{"fails":"x","until":null}')
  assert.ok(await vault.tryPasscode('482915'))
  assert.equal(vault.readGuard().fails, 0)
  assert.ok(made.recovery)
})

await test('ten years of ticks still add up in a blink', () => {
  const habits = Array.from({ length: 40 }, (_, i) => ({ id: `h${i}`, name: `Habit ${i}`, created: '2017-01-01' }))
  const logs = {}
  for (let i = 0; i < 3650; i++) { const x = new Date(2026, 11, 22 - i); logs[`${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`] = habits.filter(() => rnd() < 0.7).map((h) => h.id) }
  const d = model.normalize({ habits, logs })
  const t = performance.now()
  const ix = stats.buildIndex(d.logs)
  stats.monthStats(d, 2026, 11, now, ix); stats.rolling(d, now, ix); stats.achievements(d, now, ix)
  assert.ok(performance.now() - t < 700, `took ${performance.now() - t} ms`)
})

await vite.close()
console.log(`\n${passed} passed${process.exitCode ? ', with failures' : ''}`)
process.exit()
