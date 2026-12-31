# How to release a new version of Steady

Everything here can be done by hand, by one person, on this computer.

## 1. How the pieces fit

```
Steady folder  --push-->  GitHub  --automatic-->  Vercel  -->  steady-habits-ten.vercel.app
(the code)                (the copy)              (the host)     the web app, steady.apk and latest.json
                                                                        |
                                          NorthStarDevs page reads latest.json by itself
                                          Portfolio links to the NorthStarDevs page
```

- **The app on a phone** checks the website each time it is opened. If there is something newer, a small bar says **Update**.
- **Two kinds of update, chosen for you:**
  - *Only screens changed* (most of the time): one tap, a few seconds, no questions from Android.
  - *The Android half changed* (new widget, new permission, new plugin): one tap, then Android asks the person to confirm.
- **Every update is signed** with `android\steady-updates.pem`, which is only on your computer. Phones refuse anything else, even if someone breaks into GitHub or Vercel.
- **If a new version does not start** on a phone, that phone goes back to the old one by itself.
- **Vercel** only hosts files. Your computer builds everything, and it travels to Vercel through GitHub.
- **NorthStarDevs and the portfolio** need no change for a new version.

## 2. Release a new version

1. Finish your changes and save the files.
2. Open **File Explorer**, go to `Downloads`, `PROJECTS`, `Habit Tracker`.
3. Double-click **Release Steady.cmd**. If Windows warns you, click **More info**, then **Run anyway**.
4. **New version**: press Enter to accept the suggestion, or type your own, like `3.1.0`.
5. **What changed**: type one line, like `Weekly goals`, and press Enter. People see this line after they update.
6. Wait. It runs the tests, builds the app and checks its signature. This takes about 5 minutes.
7. It lists the files that will become public. Read the list.
8. Leave that window open and try the app on your own phone first (part 3).
9. Type `y` and press Enter to publish. Type `n` to stop. Nothing is public until you type `y`.
10. Wait for **DONE**. It has then downloaded the app from the website and confirmed it is the one you built.

If it says **STOPPED**, nothing was published. Read the line and look in part 7.

## 3. Try it on your phone before you publish

1. Connect the phone with a USB cable. On the phone, choose **File transfer**.
2. In File Explorer, open `public`, then `download`, and copy `steady.apk` to the phone's **Download** folder.
3. On the phone, open **Files**, then **Downloads**, and tap `steady.apk`. Tap **Update**.
4. Check: your habits are still there, your passcode opens it, ticking works, and the widget is right.

Never uninstall the old one first. Uninstalling deletes your habits.

## 4. Check it is live

1. Open https://vercel.com, sign in, and click the Steady project.
2. Click **Deployments**. The top row should say **Ready**, with your message beside it.
3. Open https://steady-habits-ten.vercel.app/download/latest.json. It should show your new version.
4. Open https://northstardevs.vercel.app/products/steady and scroll to the download. It should show the same version.
5. Open Steady on your own phone. The bar should offer the new version. It can also be found by hand: **You**, then **About Steady**, then **Look for a new version**.

People on **3.0.1 or older** have no Update bar. They must install the APK from the NorthStarDevs page one last time. After that it is automatic.

## 5. Messages: maintenance and moving

Double-click **Steady Message.cmd**. No new version is needed. It asks what to say, and sends it through GitHub like everything else.

**1, Maintenance.** People see Shappo mending something, and your line. Their habits are on their own device, so they can always tap **Open Steady anyway**.

**Sending an update while maintenance is on.** Release as usual with **Release Steady.cmd**. The maintenance screen checks every minute, and the **Update** button appears on it. Releasing also switches maintenance off by itself, so the order is:

1. **Steady Message.cmd**, choose 1.
2. Fix the problem.
3. **Release Steady.cmd**. Done.

If nothing needed a new version, run **Steady Message.cmd** and choose 3.

**2, We have moved.** For a new website address, Google Play or the App Store. Type the addresses you have. People are shown how to save their data file and open it in the new Steady.

- Phones with the Android app keep their habits and can follow you to a new website by themselves. They only see the message when there is a Google Play address.
- People using it in a browser must bring their data file, because a browser keeps data for each address separately.
- **Keep the old website running for at least a year.** It is what tells people where you went.
- When the new website is on Vercel too, also change the address in `android\app\src\main\res\values\updates.xml`, `scripts\build-apk.mjs`, `scripts\release.mjs`, `scripts\message.mjs` and `src\lib\native.ts`.

**Going to Google Play.** Google does not allow apps there to install their own updates. Before you upload, take `REQUEST_INSTALL_PACKAGES` out of `AndroidManifest.xml`. Steady already sends people to Google Play when it was installed from there. Ask for this step again when you get to it, because Google's rules change.

**iPhone.** Steady works on iPhone today through Safari: open the website, tap **Share**, then **Add to Home Screen**. It updates by itself. An App Store app, and iPhone widgets, need a Mac and an Apple developer account (US$99 a year).

## 6. The two other websites

You only change these when the **words or pictures** change, not for a new version.

| To change | Open this file |
|---|---|
| Steady's text on NorthStarDevs | `Downloads\ANTIGRAVITY\PROJECT_NORTHSTAR\src\data\steady.js` |
| Steady's pictures on NorthStarDevs | `Downloads\ANTIGRAVITY\PROJECT_NORTHSTAR\public\steady` |
| Steady in your portfolio | `Downloads\ANTIGRAVITY\PROJECT_AJ-PORTFOLIO\src\data\work.js`, the list called `lab` |

To publish a change:

1. In File Explorer, open that project's folder.
2. Click the address bar, type `powershell`, and press Enter.
3. For NorthStarDevs, run these one at a time:

```powershell
git commit -m "Steady page" -- src/data/steady.js src/pages/Steady.jsx
```
```powershell
git -c credential.username=ashfaqjareed push
```

4. For the portfolio, run these one at a time:

```powershell
git commit -m "Steady in labs" -- src/data/work.js
```
```powershell
git -c credential.username=ashfaqjareed push
```

Naming the files means your other unfinished work in that folder stays private.

## 7. When something goes wrong

| What you see | What to do |
|---|---|
| `the signing key is missing`, or `the update key is missing` | Put your keys back with **Steady Keys.cmd** (part 9). |
| `GitHub has changes this computer does not` | Open PowerShell in the folder and run `git pull`, then release again. |
| A test says `FAIL` | Do not publish. The line under it says what broke. Undo your last change. |
| `did not reach GitHub`, or `denied to northstardevs` | Check the internet, then run `git -c credential.username=ashfaqjareed push origin main`. This computer has two GitHub accounts, and all three projects belong to `ashfaqjareed`. A sign-in window may open: choose that one. |
| Vercel says **Error** | Click the row, then **Build Logs**. The last red lines say why. The old site stays up. |
| A phone says **App not installed** | It has a copy signed with another key, such as an old test build. Save the data file in Steady, uninstall, install, then choose **I already use Steady**. |
| The website is broken after a release | Vercel, **Deployments**, find the last good row, click the three dots, **Instant Rollback**. Phones that already updated keep what they have. |
| `a saved change that was never published` | Run **Release Steady.cmd** first, then send the message. |
| The app itself is broken | Undo the change with `git revert HEAD`, then release with a number **higher** than the broken one. Phones never go backwards. |

## 8. Moving to a new laptop

**On the old laptop, before you give it away:**

1. Double-click **Steady Keys.cmd** and choose 1. It puts one locked file in **Downloads**. Copy it to a USB stick.
2. Publish or commit anything unfinished. GitHub has the code, but only what was pushed.
3. Do the same for NorthStarDevs and the portfolio.
4. Write down the password for the keys file somewhere that is not on the laptop.

Chats with Claude stay on the old laptop. `CLAUDE.md` in this folder tells a new chat what it needs to know.

**On the new laptop:**

1. Install **Node.js** (LTS) from https://nodejs.org.
2. Install **Git** from https://git-scm.com.
3. Install **Microsoft Build of OpenJDK 21** from https://learn.microsoft.com/java/openjdk/download.
4. Install **Android Studio** from https://developer.android.com/studio. Open it once and click through the setup, which installs the Android SDK and asks you to accept its licences.
5. In PowerShell, run these one at a time. The second and third set the name and private address on your commits:

```powershell
git clone https://github.com/ashfaqjareed/Steady.git
```
```powershell
git config --global user.name "Mohamed Ashfaq Jareed"
```
```powershell
git config --global user.email "214939367+ashfaqjareed@users.noreply.github.com"
```

6. Open the new `Steady` folder, double-click **Steady Keys.cmd**, choose 2, and drag the locked file in.
7. Double-click **Release Steady.cmd**. It tells you if anything is missing.

**If the old laptop is lost or stolen:** change your GitHub, Vercel and Google passwords the same day, and sign out all other devices there.

## 9. The three files you must never lose or share

- `android\steady-release.jks`
- `android\app\keystore.properties`
- `android\steady-updates.pem`

**Lose the first two** and you can never replace the app: everyone would have to uninstall. **Lose the third** and phones stop accepting one-tap updates until they install a new APK by hand.
**Leak them** and someone could make a fake Steady that phones accept.

They are not on GitHub, on purpose. **Steady Keys.cmd** packs all three into one file locked with a password. Keep it on a USB stick and in one other safe place, and keep the password somewhere else. Never send the unlocked files by WhatsApp or email.

Turn on two-step verification for GitHub, Vercel and Google. Whoever controls those accounts controls the download.

## 10. The Play Protect warning

**Why it appears.** Google warns about apps that do not come from Google Play and that it has not seen before. Steady is new, and every new version is a new file. It is not a sign that something was found. If the message ever says **harmful app**, stop and treat it as serious.

**What helps, in order:**

1. When the phone offers to **scan** the app, choose it. Google says that warning goes away once the app has been scanned.
2. If Steady is **blocked**, ask Google to look again. Open https://developers.google.com/android/play-protect/warning-dev-guidance, scroll to **Appeals**, click **File a Play Protect appeal**, and give the link to the APK.
3. Register as a verified developer at https://android.google.com/developerconsole. Google is bringing this in worldwide during 2027, and unregistered apps will then be much harder to install.
   - **Limited** is free, needs no ID, and covers up to 50 phones that you approve one by one.
   - **Full** costs US$25, needs your ID, and has no such limit. Steady is offered to the public, so this is the one it needs.
   - Register the package name `com.steady.habits` with the key fingerprint
     `83b75c5beb1373598171d38d3c853ff300eaf289a88facc3bd20efa102fcec98`
4. The lasting answer is **Google Play** (also US$25, once). If you go there, choose to use your **existing** key, so people who already have Steady can update.

Never tell people to turn Play Protect off.

## 11. If there is ever a security problem

1. **Contain.** Put a message up (part 5). In Vercel, roll back or pause the project. Change the GitHub and Vercel passwords.
2. **Write down** what happened, when, which versions and how many people.
3. **Tell people** on the download page, in plain words, and say what to do.
4. **Fix**, release a new version, and replace anything that leaked.
5. **Report.** You are the one responsible for Steady. The draft Sri Lankan rules point to telling the Data Protection Authority within 72 hours where feasible. Check https://dpa.gov.lk for the rule in force.
