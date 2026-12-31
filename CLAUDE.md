# Steady

A private habit tracker: React web app, packed for Android with Capacitor. Made by NorthStarDevs. Given to real people, so their data comes first.

- **Read `HOW-TO-RELEASE.md` before publishing anything.** Nothing is pushed or sent without the owner's clear yes.
- Everything a person types lives in an encrypted vault on their device (`src/lib/vault.ts`). There is no account and no server. The website only hands out files.
- Never store a passcode, log personal data, or add analytics. Update `PRIVACY-RECORD.md` and `public/privacy.html` before anything new leaves the device or a permission is added.
- The widget note (`src/lib/widget.ts`) is readable outside the vault: numbers only, never a name.
- Updates: `Updater.java` on the phone, `src/lib/updates.ts` on screen, `scripts/ota.mjs` signs them. Messages must always have a way past them. No kill switch.
- Keys (`*.jks`, `*.pem`, `keystore.properties`) are never committed.
- Check work with `npm test`, then `tests/phone/` on an emulator for anything native. Look at the screens at 320 and 360 wide.
- Style: short plain sentences, no em-dashes, no emoji. Shappo is drawn in code in `src/lib/shappo.ts`.
- This folder is the root of Git. Never run Git from the home folder.
