# Steady

A private habit tracker for the web and Android, kept by a small pixel character called Shappo.
Tick habits, and tell Shappo anything else you must not forget: "call mum tomorrow at 5pm".

Everything is encrypted on the device with a key made from a six-digit passcode. There is no account and no server holding anyone's data.

## Run it

```
npm install
npm run dev      # the app at localhost:5173
npm test         # attacks the vault, the backup reader and Shappo's understanding
npm run build    # type check and production build
npm run icons    # redraws every icon from Shappo's pixels
npm run apk      # signed Android app, checked, into public/download
npm run release  # new version, start to finish. See HOW-TO-RELEASE.md
```

`npm run apk` needs JDK 21, the Android SDK, and two files that are never committed:
`android/steady-release.jks` and `android/app/keystore.properties`. Keep a backup of both.
An update signed with any other key will not install over the app people already have.

## Where things are

| | |
|---|---|
| `src/lib/vault.ts`, `crypto.ts` | Encryption, passcode, recovery code, waits after wrong tries |
| `src/lib/model.ts` | The shape of the data, and the only way untrusted data gets in |
| `src/lib/assistant.ts` | What Shappo understands. Patterns on the device, not a language model |
| `src/lib/shappo.ts` | Shappo himself, drawn from code |
| `android/` | The Android app and its home-screen widget |
| `vercel.json` | Security headers for the website |

Pushing to `main` deploys the site through Vercel.
