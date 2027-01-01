import { useEffect, useRef, useState } from 'react'
import * as bio from '../../lib/biometric'
import { haptic } from '../../lib/haptics'
import type { Data, Habit } from '../../lib/model'
import { achievements, type Index } from '../../lib/stats'
import { ACCENTS, type AccentId, type ThemeMode } from '../../lib/theme'
import { Archive, ArrowOut, ChevronR, ClockIcon, Download, Finger, Flame, Phone, Shield, Trophy, Upload, VolumeIcon } from '../Icons'
import { Glyph } from '../Glyph'
import { askNative, isNative, nativeAllowed, SITE } from '../../lib/native'
import { playChime } from '../../lib/sound'
import { look, looksForUpdates, pinWidget, setLooksForUpdates, update, useUpdates } from '../../lib/updates'
import { OpenFile, SaveFileSheet } from '../DataFile'
import { OUTFITS } from '../../lib/shappo'
import { dress, FACES, Shappo } from '../Shappo'
import { Card } from '../Panels'
import { TimeWheel } from '../TimeWheel'
import { HoldButton, Row, Segment, Sheet, Switch, toast } from '../ui'

type Set = (fn: (d: Data) => Data) => void
const setS = (set: Set, patch: Partial<Data['settings']>) =>
  set((d) => ({ ...d, settings: { ...d.settings, ...patch } }))

const GO = <span className="row-go"><ChevronR width={18} height={18} /></span>

/* ================= Active Steady Status Hero (Settings Top Bento) ================= */
export function YouHeroCard({ data, set, streak }: { data: Data; set: Set; streak: number }) {
  const s = data.settings
  const activeCount = data.habits.filter((h) => !h.archived).length
  const enrolled = bio.isEnrolled()
  const segments = 16
  const filled = Math.min(segments, Math.max(2, Math.round((Math.min(streak, 14) / 14) * segments)))

  return (
    <Card className="you-hero feature" i={0} label="Active Steady status">
      <div className="you-hero-top">
        <span className="you-hero-pill">ACTIVE STEADY</span>
        <span className="you-hero-lock"><Shield width={14} height={14} /> AES-256 Vault</span>
      </div>

      <div className="you-hero-main">
        <div className="you-hero-mascot">
          <Shappo act="cheer" outfit={dress(s.outfit, new Date())} />
        </div>
        <div className="you-hero-stats">
          <strong className="you-hero-num num">{activeCount}</strong>
          <span className="you-hero-sub">habits active · {streak} day streak</span>
          <div className="you-hero-meter" aria-hidden="true">
            {Array.from({ length: segments }, (_, i) => (
              <i key={i} className={i < filled ? 'is-on' : ''} />
            ))}
          </div>
        </div>
      </div>

      <div className="you-hero-tiles">
        <button
          type="button"
          className={`you-tile ${s.sound !== false ? 'is-on' : ''}`}
          onClick={() => {
            const next = s.sound === false
            setS(set, { sound: next })
            if (next) setTimeout(playChime, 20)
            toast(next ? 'Sound effects on.' : 'Sound effects muted.')
          }}
        >
          <VolumeIcon width={18} height={18} />
          <span>{s.sound !== false ? 'Sound On' : 'Sound Off'}</span>
        </button>

        <div className={`you-tile ${enrolled ? 'is-on' : ''}`}>
          <Finger width={18} height={18} />
          <span>{enrolled ? 'Fingerprint On' : 'Passcode Only'}</span>
        </div>

        <div className={`you-tile ${s.reminder ? 'is-on' : ''}`}>
          <ClockIcon width={18} height={18} />
          <span>{s.reminder ? `Clock ${s.reminder}` : 'Clock Off'}</span>
        </div>
      </div>
    </Card>
  )
}

/* ================= Profile ================= */
export function ProfileCard({ data, set, now, ix }: { data: Data; set: Set; now: Date; ix: Index }) {
  const [draft, setDraft] = useState(data.profile.name)
  const file = useRef<HTMLInputElement>(null)
  const list = achievements(data, now, ix)

  const pickImage = async (f: File | undefined) => {
    if (!f) return
    if (!/^image\/(png|jpeg|webp|gif)$/.test(f.type)) { toast('Pick a PNG, JPEG, WebP or GIF.', 'warn'); return }
    if (f.size > 8_000_000) { toast('That image is too large.', 'warn'); return }
    try {
      // Re-drawn through a canvas, so only pixels survive — any metadata or
      // payload riding along in the original file is dropped here.
      const bmp = await createImageBitmap(f)
      const S = 192
      const c = document.createElement('canvas')
      c.width = S; c.height = S
      const ctx = c.getContext('2d')!
      const side = Math.min(bmp.width, bmp.height)
      ctx.drawImage(bmp, (bmp.width - side) / 2, (bmp.height - side) / 2, side, side, 0, 0, S, S)
      bmp.close()
      set((d) => ({ ...d, profile: { ...d.profile, avatar: c.toDataURL('image/webp', 0.86) } }))
      toast('Picture updated.', 'good')
    } catch {
      toast("That image couldn't be read.", 'warn')
    } finally {
      if (file.current) file.current.value = ''
    }
  }

  const avatar = data.profile.avatar
  return (
    <Card className="c-half" i={1} label="Your profile">
      <div className="card-head"><div><p className="eyebrow">About you</p><h2 className="card-title">Profile</h2></div></div>
      <div className="stack">
        <form className="field" onSubmit={(e) => { e.preventDefault(); (e.currentTarget.elements[0] as HTMLElement).blur() }}>
          <label className="field-label" htmlFor="you-name">Name</label>
          <input
            id="you-name" type="text" value={draft} maxLength={24} placeholder="First name or nickname" autoComplete="given-name"
            onChange={(e) => setDraft(e.target.value)}
            onBlur={() => set((d) => ({ ...d, profile: { ...d.profile, name: draft.trim().slice(0, 24) } }))}
          />
        </form>
        <div className="group">
          <p className="group-label">Picture</p>
          <div className="faces">
            {FACES.map((f) => (
              <button
                key={f.id} className="face-btn" aria-pressed={avatar === f.id} aria-label={OUTFITS.find((x) => x.id === f.outfit)!.label}
                onClick={() => { haptic('select'); set((d) => ({ ...d, profile: { ...d.profile, avatar: f.id } })) }}
              >
                <span className="face" style={{ background: f.bg }}><Shappo act="idle" outfit={f.outfit} head still /></span>
              </button>
            ))}
            <button className="face-btn" onClick={() => file.current?.click()} aria-label="Use your own photo" aria-pressed={!!avatar?.startsWith('data:')}>
              {avatar?.startsWith('data:') ? <img src={avatar} alt="" width={54} height={54} /> : <Upload />}
            </button>
          </div>
          <input ref={file} type="file" accept="image/png,image/jpeg,image/webp,image/gif" hidden onChange={(e) => pickImage(e.target.files?.[0])} />
          <p className="group-note">A photo of your own is shrunk, stripped of its location data and locked away with the rest.</p>
        </div>
      </div>

      <p className="group-label" style={{ margin: '24px 0 10px' }}>Milestones</p>
      <div className="badges">
        {list.map((a) => (
          <div key={a.id} className={`badge ${a.earned ? 'is-earned' : ''}`}>
            <span className="badge-ico">{a.id === 'week' || a.id === 'month' ? <Flame width={17} height={17} /> : <Trophy width={17} height={17} />}</span>
            <span style={{ minWidth: 0 }}>
              <span className="badge-title">{a.label}</span>
              <span className="badge-sub" style={{ display: 'block' }}>{a.earned ? 'Earned' : a.detail}</span>
            </span>
          </div>
        ))}
      </div>
    </Card>
  )
}

/* ================= Look ================= */
export function AppearanceCard({ data, set }: { data: Data; set: Set }) {
  const s = data.settings
  return (
    <Card className="c-half" i={2} label="Appearance">
      <div className="card-head"><div><p className="eyebrow">Look</p><h2 className="card-title">Appearance</h2></div></div>
      <div className="stack">
        <div className="group">
          <p className="group-label">Theme</p>
          <Segment<ThemeMode>
            name="theme" value={s.theme} onChange={(v) => setS(set, { theme: v })}
            options={[{ v: 'auto', label: 'Auto' }, { v: 'light', label: 'Light' }, { v: 'dark', label: 'Dark' }]}
          />
          <p className="group-note">{s.theme === 'auto' ? 'Follows your phone or computer.' : s.theme === 'light' ? 'Always light.' : 'Always dark.'}</p>
        </div>
        <div className="group">
          <p className="group-label">Accent</p>
          <div className="swatches">
            {ACCENTS.map((a) => (
              <button
                key={a.id} className="swatch" aria-pressed={s.accent === a.id} aria-label={a.label}
                onClick={() => { haptic('select'); setS(set, { accent: a.id as AccentId }) }}
              >
                <i style={{ background: a.dark }} />
              </button>
            ))}
          </div>
          <p className="group-note">Buttons, ticks and highlights take this colour.</p>
        </div>
        <div className="group">
          <p className="group-label">Motion</p>
          <Segment<'full' | 'calm'>
            name="motion" value={s.motion} onChange={(v) => setS(set, { motion: v })}
            options={[{ v: 'full', label: 'Full' }, { v: 'calm', label: 'Calm' }]}
          />
          <p className="group-note">Calm strips animation down to the essentials. Your system setting is always respected too.</p>
        </div>
        <div className="rows">
          <Row title="Sound effects" sub="Tactile ticks on the time wheel and gentle chimes">
            <span className="row-value">
              <VolumeIcon width={17} height={17} />
              <Switch
                checked={s.sound !== false}
                onChange={(v) => {
                  setS(set, { sound: v })
                  if (v) setTimeout(playChime, 20)
                }}
                label="Sound effects"
              />
            </span>
          </Row>
        </div>
      </div>
    </Card>
  )
}

/* ================= Rhythm ================= */
export function RhythmCard({ data, set, onNotify }: { data: Data; set: Set; onNotify: () => void }) {
  const s = data.settings
  const [clockSheet, setClockSheet] = useState(false)
  const [perm, setPerm] = useState<NotificationPermission | 'unsupported'>(
    isNative() ? 'default' : typeof Notification === 'undefined' ? 'unsupported' : Notification.permission,
  )
  useEffect(() => { if (isNative()) nativeAllowed().then((ok) => setPerm(ok ? 'granted' : 'default')) }, [])
  const allow = async () => {
    if (isNative()) setPerm((await askNative()) ? 'granted' : 'denied')
    else setPerm(await Notification.requestPermission())
    onNotify()
  }
  return (
    <Card className="c-half" i={3} label="Rhythm and reminders">
      <div className="card-head"><div><p className="eyebrow">Day to day</p><h2 className="card-title">Rhythm</h2></div></div>
      <div className="stack">
        <div className="group">
          <p className="group-label">Week starts on</p>
          <Segment<0 | 1>
            name="weekstart" value={s.weekStart} onChange={(v) => setS(set, { weekStart: v })}
            options={[{ v: 1, label: 'Monday' }, { v: 0, label: 'Sunday' }]}
          />
        </div>

        <div className="rows">
          <Row title="Daily reminder" sub={s.reminder ? `A nudge at ${s.reminder}` : 'Off'} onClick={() => { haptic('tap'); setClockSheet(true) }}>
            <span className="row-value">
              <span className="chip num">{s.reminder ?? 'Set time'}</span>
              {s.reminder && (
                <button
                  type="button"
                  className="chip"
                  onClick={(e) => { e.stopPropagation(); setS(set, { reminder: null }); toast('Reminder turned off.') }}
                >Clear</button>
              )}
            </span>
          </Row>
          <Sheet open={clockSheet} onClose={() => setClockSheet(false)} title="Daily reminder clock">
            <TimeWheel
              value={s.reminder}
              label="Daily reminder clock"
              onChange={(v) => setS(set, { reminder: v })}
              onDone={() => { setClockSheet(false); toast('Reminder clock updated.', 'good') }}
              onClear={s.reminder ? () => { setS(set, { reminder: null }); setClockSheet(false); toast('Reminder turned off.') } : undefined}
            />
          </Sheet>
          <Row title="Nudge me when I miss a day" sub="Only if a whole day went by with nothing ticked">
            <Switch checked={s.missedNudge} onChange={(v) => setS(set, { missedNudge: v })} label="Missed day nudge" />
          </Row>
          <Row title="Morning warm-up" sub="A ten-second game the first time you open it each day">
            <Switch checked={s.morningGame} onChange={(v) => setS(set, { morningGame: v })} label="Morning warm-up" />
          </Row>
          <Row title="Guard the past" sub={s.backfillGate === 'puzzle' ? 'A small puzzle before ticking a closed day' : 'Back-date freely'}>
            <Switch
              checked={s.backfillGate === 'puzzle'}
              onChange={(v) => setS(set, { backfillGate: v ? 'puzzle' : 'off' })}
              label="Guard the past"
            />
          </Row>
          <Row title={`Show ${s.mascotName}`} sub="He stands on the front page and does his own thing">
            <Switch checked={s.mascot} onChange={(v) => setS(set, { mascot: v })} label="Show the mascot" />
          </Row>
          <Row title="His name" sub="Up to sixteen letters">
            <input
              type="text" className="inline-input" value={s.mascotName} maxLength={16} aria-label="Mascot name" style={{ width: 132 }}
              onChange={(e) => setS(set, { mascotName: e.target.value.slice(0, 16) })}
              onBlur={(e) => { if (!e.target.value.trim()) setS(set, { mascotName: 'Shappo' }) }}
            />
          </Row>
          <Row title="Vibration" sub="A tap you can feel, on phones that support it">
            <Switch checked={s.haptics} onChange={(v) => setS(set, { haptics: v })} label="Vibration" />
          </Row>
        </div>

        <div className="group">
          <p className="group-label">What he wears</p>
          <div className="wardrobe">
            {([{ id: 'auto', label: 'By season' }, ...OUTFITS] as const).map((x) => (
              <button
                key={x.id} className="wear" aria-pressed={s.outfit === x.id}
                onClick={() => { haptic('select'); setS(set, { outfit: x.id }) }}
              >
                <Shappo act="idle" head still outfit={dress(x.id, new Date())} />
                {x.label}
              </button>
            ))}
          </div>
        </div>

        {(s.reminder || s.missedNudge) && perm !== 'granted' && (
          <div className="confirm">
            <p className="small">
              {perm === 'denied' ? 'Notifications are blocked. You can allow them in your device settings.' : perm === 'unsupported'
                ? 'This browser cannot show reminders. They only appear while Steady is open.'
                : 'Reminders need permission to show a notification.'}
            </p>
            {perm === 'default' && (
              <button className="btn btn--accent" onClick={allow}>
                Allow reminders
              </button>
            )}
          </div>
        )}
        <p className="group-note">
          {isNative()
            ? 'Reminders arrive even when Steady is closed, within a few minutes of the time. They never name a habit or a task, because anyone can read a lock screen.'
            : 'In a browser, reminders only arrive while Steady is open. The Android app can remind you when it is closed.'}
        </p>
      </div>
    </Card>
  )
}

/* ================= Security ================= */
export function SecurityCard({ data, set, onChangePin, getPin }: {
  data: Data; set: Set; onChangePin: () => void; getPin: () => Promise<string | null>
}) {
  const s = data.settings
  const [enrolled, setEnrolled] = useState(bio.isEnrolled())
  const [canBio, setCanBio] = useState(false)
  useEffect(() => { bio.isSupported().then(setCanBio) }, [])

  const toggleBio = async (want: boolean) => {
    if (!want) { bio.forget(); setEnrolled(false); toast('Fingerprint unlock is off.'); return }
    const pin = await getPin()
    if (!pin) return
    const ok = await bio.enroll(pin)
    setEnrolled(ok)
    toast(ok ? 'Fingerprint unlock is on.' : 'This device would not set that up.', ok ? 'good' : 'warn')
  }

  return (
    <Card className="c-half" i={4} label="Security">
      <div className="card-head">
        <div><p className="eyebrow">Your key, nobody else's</p><h2 className="card-title">Security</h2></div>
        <Shield width={20} height={20} className="muted" />
      </div>
      <div className="stack">
        <div className="group">
          <p className="group-label">Lock automatically after</p>
          <Segment<1 | 5 | 15 | 30>
            name="autolock" value={s.autoLock} onChange={(v) => setS(set, { autoLock: v })}
            options={[{ v: 1, label: '1 min' }, { v: 5, label: '5 min' }, { v: 15, label: '15 min' }, { v: 30, label: '30 min' }]}
          />
        </div>
        <div className="rows">
          <Row title="Lock when I switch away" sub="Hides everything the moment Steady goes to the background">
            <Switch checked={s.lockOnBackground} onChange={(v) => setS(set, { lockOnBackground: v })} label="Lock on background" />
          </Row>
          <Row title="Change passcode" sub="You will need the current one" onClick={onChangePin}>{GO}</Row>
          <Row
            title="Fingerprint or face unlock"
            sub={
              enrolled
                ? 'On for this device. Your passcode is sealed behind your fingerprint'
                : canBio
                  ? 'Tap to seal your passcode behind your fingerprint'
                  : 'Available on supported phones & browsers. Native biometric lock is also coming to Steady'
            }
          >
            <span className="row-value">
              <Finger width={17} height={17} />
              {canBio ? (
                <Switch checked={enrolled} onChange={toggleBio} label="Fingerprint unlock" />
              ) : (
                <span className="chip">Coming</span>
              )}
            </span>
          </Row>
        </div>
        <p className="group-note">
          Habits are encrypted on this device with a key made from your passcode (PBKDF2, 600,000 rounds,
          AES-256-GCM). The passcode is never written down, and five wrong tries start a wait that doubles.
          Someone who copies the locked file off your device could still try all the six-digit codes, so
          keep a screen lock on the phone as well.
        </p>
      </div>
    </Card>
  )
}

/* ================= Data ================= */
export function DataCard({ data, set, onInstall, onErase, onEditHabit }: {
  data: Data; set: Set; onInstall: () => void; onErase: () => void
  onEditHabit: (h: Habit, e: { currentTarget: Element }) => void
}) {
  const [pending, setPending] = useState<Data | null>(null)
  const [saving, setSaving] = useState(false)
  const archived = data.habits.filter((h) => h.archived)

  return (
    <Card className="c-half" i={5} label="Your data">
      <div className="card-head"><div><p className="eyebrow">Yours to keep</p><h2 className="card-title">Data</h2></div></div>
      <div className="stack">
        <div className="rows">
          <Row title="Put Steady on a phone" sub="A code to scan, and how to install it" onClick={onInstall}>
            <span className="row-go"><Phone width={18} height={18} /></span>
          </Row>
          <Row title="Save my data file" sub="Everything in one locked file, for a new phone or a new address" onClick={() => setSaving(true)}>
            <span className="row-go"><Download width={18} height={18} /></span>
          </Row>
          <OpenFile onData={setPending}>
            {(ask) => (
              <Row title="Open a data file" sub="Replaces what is here now" onClick={ask}>
                <span className="row-go"><Upload width={18} height={18} /></span>
              </Row>
            )}
          </OpenFile>
        </div>
        <SaveFileSheet open={saving} onClose={() => setSaving(false)} data={data} />

        {pending && (
          <div className="confirm">
            <p>Replace your {data.habits.length} habits with the {pending.habits.length} in this file?</p>
            <div className="form-actions row">
              <button
                className="btn btn--accent"
                onClick={() => { set(() => pending); setPending(null); toast('Your data is in.', 'good') }}
              >Replace</button>
              <button className="btn btn--ghost" onClick={() => setPending(null)}>Keep mine</button>
            </div>
          </div>
        )}

        {archived.length > 0 && (
          <div className="group">
            <p className="group-label"><Archive width={13} height={13} style={{ display: 'inline', verticalAlign: '-2px' }} /> Archived</p>
            <div className="presets">
              {archived.map((h) => (
                <button key={h.id} className="chip" onClick={(e) => onEditHabit(h, e)}><Glyph icon={h.icon} size={17} /> {h.name}</button>
              ))}
            </div>
            <p className="group-note">Archived habits keep their history and stay out of today's list.</p>
          </div>
        )}

        <div className="group">
          <p className="group-label">Erase everything on this device</p>
          <p className="group-note">Habits, ticks, your list, your passcode and any fingerprint unlock. It cannot be undone.</p>
          <HoldButton onConfirm={onErase}>Hold to erase all data</HoldButton>
        </div>
      </div>
    </Card>
  )
}

/* ================= Widgets ================= */
const WIDGETS = [
  { id: 'today', name: 'Today', sub: 'A ring. Stretch it and your week appears' },
  { id: 'week', name: 'Your week', sub: 'Seven days, side by side' },
  { id: 'month', name: 'Your days', sub: 'A square for every day' },
  { id: 'run', name: 'Days in a row', sub: 'One big number' },
  { id: 'shappo', name: 'Shappo', sub: 'He stands outside, in whatever light there is' },
]
export function WidgetsCard() {
  const native = isNative()
  const add = async (id: string) => {
    haptic('select')
    if (!(await pinWidget(id))) toast('Hold an empty part of your home screen, tap Widgets, then find Steady.', 'warn')
  }
  return (
    <Card className="c-half" i={5} label="Home-screen widgets">
      <div className="card-head"><div><p className="eyebrow">Without opening it</p><h2 className="card-title">Widgets</h2></div></div>
      <ul className="wids">
        {WIDGETS.map((w) => (
          <li key={w.id} className={`wid wid--${w.id}`}>
            <img src={`/widgets/${w.id}.webp`} alt="" loading="lazy" />
            <span className="row-main"><span className="row-title">{w.name}</span><span className="row-sub">{w.sub}</span></span>
            {native && <button className="chip" onClick={() => void add(w.id)} aria-label={`Add the ${w.name} widget`}>Add</button>}
          </li>
        ))}
      </ul>
      <p className="group-note" style={{ marginTop: 16 }}>
        {native
          ? 'Hold a widget on your home screen to resize it. They show numbers only, never the name of a habit, because anyone can look at a home screen.'
          : 'Widgets come with the Android app. Apple only allows them in apps from the App Store, so on iPhone and iPad Steady has none yet.'}
      </p>
    </Card>
  )
}

/* ================= About ================= */
export function AboutCard({ version }: { version: string }) {
  const { offer } = useUpdates()
  const [on, setOn] = useState(looksForUpdates)
  const [state, setState] = useState('')
  const check = async () => {
    setState('Looking…')
    const r = await look()
    setState(r === 'new' ? '' : r === 'latest' ? 'You have the latest version' : 'Could not reach the website. Try again later')
  }
  return (
    <Card className="c-half feature" i={6} label="About Steady">
      <div className="about">
        <Shappo act="wave" outfit={dress('auto', new Date())} />
        <p className="about-line">What you track stays on your device. Nobody can read it without your passcode, and that includes the person who built this.</p>
        <div className="about-notice">
          <span className="you-hero-pill">FREE FOR NOW · ROADMAP</span>
          <p className="small">
            Steady is free right now. When it launches on Google Play and the Apple App Store, it will carry a fair price.
            New features like enhanced native fingerprint unlock and more widgets are coming to Steady.
          </p>
        </div>
        <p className="group-note">Version {version}. A NorthStarDevs product.</p>
        <div className="rows about-rows">
          <Row
            title={offer ? `Steady ${offer.version} is ready` : 'Look for a new version'} sub={offer ? offer.news || 'Tap to update' : state || `You have ${version}`}
            onClick={() => void (offer ? update() : check())}
          >{GO}</Row>
          <Row title="Look by itself" sub="When you open Steady. It asks the website for the newest version and sends nothing about you">
            <Switch checked={on} onChange={(v) => { setOn(v); setLooksForUpdates(v) }} label="Look for new versions by itself" />
          </Row>
        </div>
        <div className="about-links">
          <a className="chip" href={`${isNative() ? SITE : ''}/privacy.html`} target="_blank" rel="noopener noreferrer">Privacy <ArrowOut width={15} height={15} /></a>
          <a className="chip" href={`${isNative() ? SITE : ''}/licences.txt`} target="_blank" rel="noopener noreferrer">Licences <ArrowOut width={15} height={15} /></a>
        </div>
      </div>
    </Card>
  )
}

