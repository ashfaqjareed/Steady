import type { CapacitorConfig } from '@capacitor/cli'

/**
 * The Android shell. It loads the built web app from inside the APK — no dev
 * server, no network round-trip on launch, and nothing to misconfigure later.
 *
 * `androidScheme: 'https'` matters more than it looks: the Web Crypto API that
 * encrypts the vault refuses to run on an insecure origin, and the default
 * `http://localhost` scheme is not one. Without this the app installs fine and
 * then cannot open anybody's habits.
 */
const config: CapacitorConfig = {
  appId: 'com.steady.habits',
  appName: 'Steady',
  webDir: 'dist',
  android: {
    // Keep the WebView on the same colour as the app so there is no white
    // flash between the splash and the first paint.
    backgroundColor: '#CBD8B9',
    allowMixedContent: false,
  },
  server: {
    androidScheme: 'https',
  },
}

export default config
