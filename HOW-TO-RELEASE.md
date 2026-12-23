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

- **The APK** is the web app packed for Android and signed with your key. It is a copy, so it does not change when the website does. People have to install the new one.
- **Vercel** only hosts files. It does not build the APK. Your computer does, and the APK travels to Vercel through GitHub.
- **NorthStarDevs and the portfolio** need no change for a new version, once the edits in part 5 are published.

## 2. Release a new version

1. Finish your changes and save the files.
2. Open **File Explorer**, go to `Downloads`, `PROJECTS`, `Habit Tracker`.
3. Double-click **Release Steady.cmd**. If Windows warns you, click **More info**, then **Run anyway**.
4. **New version**: press Enter to accept the suggestion, or type your own, like `3.1.0`.
5. **What changed**: type one line, like `Added weekly goals`, and press Enter.
6. Wait. It runs the tests, builds the app and checks its signature. This takes about 5 minutes.
7. It lists the files that will become public. Read the list.
8. Leave that window open and try the app on your own phone first (part 3).
9. Type `y` and press Enter to publish. Type `n` to stop. Nothing is public until you type `y`.
10. Wait for **DONE**. It has then downloaded the app from the website and confirmed it is the one you built.

If it says **STOPPED**, nothing was published. Read the line and look in part 6.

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
5. Tell people a new version is out. Phones do not update by themselves, because Steady is not on Google Play. In the app they can tap **You**, then **About Steady**, then **Look for a new version**.

## 5. The two other websites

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
git push
```

4. For the portfolio, run these one at a time:

```powershell
git commit -m "Steady in labs" -- src/data/work.js
```
```powershell
git push
```

Naming the files means your other unfinished work in that folder stays private.

## 6. When something goes wrong

| What you see | What to do |
|---|---|
| `the signing key is missing` | Restore both files from your backup (part 8). |
| `GitHub has changes this computer does not` | Open PowerShell in the folder and run `git pull`, then release again. |
| A test says `FAIL` | Do not publish. The line under it says what broke. Undo your last change. |
| `did not reach GitHub` | Check the internet, then run `git push origin main`. A sign-in window may open. |
| Vercel says **Error** | Click the row, then **Build Logs**. The last red lines say why. The old site stays up. |
| A phone says **App not installed** | It has a copy signed with another key, such as an old test build. Export a backup in Steady, uninstall, then install. |
| The website is broken after a release | Vercel, **Deployments**, find the last good row, click the three dots, **Instant Rollback**. |
| The app itself is broken | Undo the change with `git revert HEAD`, then release with a number **higher** than the broken one. Phones never go backwards. |

## 7. Setting up a new computer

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

6. Put the two key files back in the new `Steady` folder: `android\steady-release.jks` and `android\app\keystore.properties`.
7. Double-click **Release Steady.cmd**.

## 8. The two files you must never lose or share

- `android\steady-release.jks`
- `android\app\keystore.properties`

**Lose them** and you can never update Steady again: everyone would have to uninstall, and lose their habits.
**Leak them** and someone could make a fake Steady that installs over the real one.

They are not on GitHub, on purpose. Copy both to a USB stick, and keep a second copy in a password manager or an encrypted folder. Never send them by WhatsApp or email.

Turn on two-step verification for GitHub, Vercel and Google. Whoever controls those accounts controls the download.

## 9. The Play Protect warning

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

## 10. If there is ever a security problem

1. **Contain.** In Vercel, roll back or pause the project. Change the GitHub and Vercel passwords.
2. **Write down** what happened, when, which versions and how many people.
3. **Tell people** on the download page, in plain words, and say what to do.
4. **Fix**, release a new version, and replace anything that leaked.
5. **Report.** You are the one responsible for Steady. The draft Sri Lankan rules point to telling the Data Protection Authority within 72 hours where feasible. Check https://dpa.gov.lk for the rule in force.
