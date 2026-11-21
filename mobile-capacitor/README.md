# Shoperic Mobile (Capacitor shell)

Native Android & iOS shell for the **Shoperic** e-commerce store, built with
[Capacitor 6](https://capacitorjs.com/).

The Next.js store (`../user-portal`) is deployed separately. This app is a thin
branded WebView wrapper: it loads the live store URL (`server.url` in
`capacitor.config.ts`, driven by the `STORE_URL` env var) — one web codebase, a
real app-store presence, nothing to rebuild when the store changes.

| | |
| --- | --- |
| App ID | `com.shoperic.store` |
| App name | `Shoperic` |
| Brand color | `#ea580c` (orange) |
| Deep-link scheme | `shoperic://` |
| Capacitor | 6.x (Android SDK 34, iOS Xcode 15+) |

## Prerequisites

- **Node.js 18+** with **bun** (or npm) — Capacitor 6 requires Node ≥ 18
- **Android:** [Android Studio](https://developer.android.com/studio), SDK 34+
- **iOS:** Xcode 15+ + CocoaPods (**macOS only**)

## Setup

```bash
bun install                 # or: npm install
cp .env.example .env        # then edit .env
bun run sync                # stamps STORE_URL + runs `cap sync`
```

`bun run sync` (→ `scripts/sync.mjs`) resolves `STORE_URL` in this order:
`--url` CLI flag → `STORE_URL` env var → `.env` file. It validates the URL,
writes it into `www/store-url.js` (used by the fallback pages), and runs
`cap sync` with the variable exported so `capacitor.config.ts` picks it up.

> `typescript` is a devDependency for a reason: the Capacitor CLI cannot load
> `capacitor.config.ts` without it (`cap` fails with "Could not find
> installation of TypeScript"). It comes with `bun install`.

- `bun run sync:prod` — same, but **refuses non-`https://` URLs** (use for
  release builds; plain-`http://` dev URLs additionally auto-enable Android
  cleartext, which must never ship).
- If `STORE_URL` is **unset**, `server.url` is omitted: the app boots the local
  `www/index.html`, a branded page with setup instructions (and a loading state
  that auto-redirects when a URL is known).

## Add native platforms

Generated once per machine (folders are git-ignored):

```bash
bunx cap add android
bunx cap add ios        # macOS only
bun run sync            # re-sync config + web assets into the native projects
```

> **Changing the app ID later?** `cap sync` does not rename an existing native
> package. Easiest fix: delete `android/` (and/or `ios/`) and re-run
> `cap add …` — the folders are generated, so nothing is lost.

## Run

```bash
bun run open:android     # opens Android Studio
bun run open:ios         # opens Xcode (macOS only)
```

Run on a device/emulator from the IDE as you would any native app.
**Always test payments and OAuth flows on a real device** — emulators lack UPI
apps, bank apps and reliable payment-network behavior.

## Changing the store URL

The URL is resolved when the Capacitor CLI runs:

1. Set `STORE_URL` (`.env`, shell export, or `bun run sync -- --url …`).
2. Re-run `bun run sync` and rebuild/redeploy the native app.

Local dev example (points the shell at a local Next.js server; auto-enables
Android cleartext for that build only):

```bash
bun run sync -- --url http://192.168.1.20:3000
```

## Deep links (`shoperic://`)

The native folders are git-ignored, so these snippets must be re-applied after
each `cap add` (or better: apply once and keep the native folder on your build
machine).

**Android** — `android/app/src/main/AndroidManifest.xml`, inside the
`<activity android:name=".MainActivity">` block, next to the existing
`<intent-filter>`:

```xml
<!-- Deep links: shoperic://… -->
<intent-filter>
    <action android:name="android.intent.action.VIEW" />
    <category android:name="android.intent.category.DEFAULT" />
    <category android:name="android.intent.category.BROWSABLE" />
    <data android:scheme="shoperic" />
</intent-filter>
```

**iOS (macOS only)** — `ios/App/App/Info.plist` (inside the top-level
`<dict>`):

```xml
<key>CFBundleURLTypes</key>
<array>
    <dict>
        <key>CFBundleURLName</key>
        <string>com.shoperic.store</string>
        <key>CFBundleURLSchemes</key>
        <array>
            <string>shoperic</string>
        </array>
    </dict>
</array>
```

Receiving links in the store: the injected Capacitor runtime fires
`appUrlOpen` — see [Native APIs from the store](#native-apis-from-the-store)
for a copy-paste listener.

## App icons & splash assets

Branded assets are generated from two source images — see
[`assets/README.md`](assets/README.md) for the full workflow:

1. Create `assets/icon.png` (1024×1024) and `assets/splash.png` (2732×2732),
   orange `#ea580c` background, white wordmark, ~10% safe margin.
2. Run:

```bash
npx @capacitor/assets generate --assetPath assets \
  --iconBackgroundColor '#ea580c' --splashBackgroundColor '#ea580c'
```

3. Re-run `bun run sync`.

Launch frame today (already configured):

- `capacitor.config.ts` → `backgroundColor: '#ea580c'` paints the WebView
  behind the very first frame; `plugins.SplashScreen` (launch show 1500 ms,
  orange background, white spinner) is applied natively by
  `@capacitor/splash-screen` at launch.
  Caveat (verified against the plugin source): on **Android 12+** the *system*
  splash screen shows the launcher icon over a window background, and the
  `backgroundColor` / spinner options do not apply to that launch instance —
  set `windowSplashScreenBackground` to `#ea580c` in
  `android/app/src/main/res/values/styles.xml` to match.
- `plugins.StatusBar` in `capacitor.config.ts` holds the canonical values
  (`style: 'DARK'` = light text, `backgroundColor: '#ea580c'`,
  `overlaysWebView: false`) — but note that `@capacitor/status-bar` 6.x does
  **not** auto-apply this block at launch. Apply it from the store (snippet
  below) or set it natively (Android: `android:statusBarColor` in
  `styles.xml`; iOS: it follows the launch storyboard / `PreferredStatusBarStyle`).

## Native APIs from the store (back button, network, status bar, deep links)

**Reality check, verified against the installed `@capacitor/android@6.2.3` /
`@capacitor/ios@6.2.3` / `@capacitor/app@6.0.3` source:**

- With `server.url` set, the **local `www/` JavaScript never executes** — the
  WebView loads the remote store. That's why this repo ships no
  `www/js/native-shell.js`: it would be dead code.
- **However**, Capacitor injects its JS runtime (`window.Capacitor` with all
  installed plugins) into the remote store: on Android via a document-start
  script / HTML-proxy injection for the store origin, on iOS via a
  `WKUserScript`. So the **store itself** can call
  `window.Capacitor.Plugins.*` — no npm install needed in `user-portal`, just
  a guarded snippet like:

```ts
// user-portal — runs only inside the native shell, no imports required
const Cap = (window as any).Capacitor;
if (Cap?.isNativePlatform?.()) {
  const { App, Network, SplashScreen, StatusBar } = Cap.Plugins;

  // Back button: decide what "back" means (see next section)
  App.addListener('backButton', ({ canGoBack }: { canGoBack: boolean }) => {
    if (canGoBack) window.history.back();
    else App.exitApp(); // or a double-tap-to-exit toast + delayed exitApp()
  });

  // Connectivity awareness → show/hide the store's offline banner
  Network.addListener('networkStatusChange', (s: { connected: boolean }) =>
    setOfflineBanner(!s.connected),
  );

  // Status bar branding (setBackgroundColor is not implemented on iOS —
  // there the system handles the bar over the launch storyboard)
  StatusBar.setStyle({ style: 'DARK' }); // light text over #ea580c
  StatusBar.setBackgroundColor({ color: '#ea580c' });
  StatusBar.setOverlaysWebView({ overlay: false });

  // Deep links (see "Deep links" above)
  App.addListener('appUrlOpen', ({ url }: { url: string }) =>
    navigate(url.replace(/^shoperic:\/\//, '/')),
  );

  SplashScreen.hide(); // if you want to cut the 1.5 s launch splash short
}
```

### Android hardware back button — actual default behavior

From `@capacitor/app@6.0.3` (`AppPlugin.java`): installing the plugin registers
an `OnBackPressedCallback` on the activity.

- **No JS listener** (current state — nothing to do):
  - WebView **can** go back → native `webView.goBack()`. This walks the
    WebView's own history stack, which contains the remote store's pages —
    in-app navigation back works out of the box with `server.url`.
  - WebView **cannot** go back (store root) → the press is consumed and
    **nothing happens**. The app does *not* exit accidentally — but it also
    can't be exited with the back key. Users exit via Home/Recents. If you
    want classic Android UX (double-tap back to exit), register the
    `backButton` listener from the store (snippet above).
- **With a JS listener** (the snippet): native fires `backButton` with
  `{ canGoBack }` and lets the store decide (`history.back()` / toast /
  `App.exitApp()`).

iOS has no hardware back button — nothing to configure.

## Payments (Razorpay)

Checkout runs in-WebView: the store's checkout view loads
`https://checkout.razorpay.com/v1/checkout.js` and opens Razorpay's checkout
modal on top of the page.

- `server.allowNavigation` already includes `*.razorpay.com` (covers
  `checkout.razorpay.com` and `api.razorpay.com`), so Razorpay's hosted
  checkout and any top-level checkout redirects stay **inside the app** and
  the success/failure callback returns to the store.
- Verified in `Bridge.launchIntent`: any host **not** matching the store host
  or `allowNavigation` opens in the **system browser** (it is not blocked).
  Consequences, to be aware of:
  - `upi://…` intents (Razorpay UPI) launch the external UPI app — correct and
    desired.
  - Netbanking / 3-D Secure bank pages on arbitrary bank domains continue in
    the external browser; the user returns to the app manually when done.
    Card/UPI flows normally complete inside the modal.
- Do **not** add wildcard bank domains to `allowNavigation` to "fix" that —
  keep the list minimal (store, `*.razorpay.com`, `*.supabase.co`).
- Image/script/XHR subresources (e.g. `*.supabase.co` product images,
  `z-cdn.chatglm.cn`) are not affected by `allowNavigation` at all — they load
  subject to normal CORS.
- **Test on a real device** before releasing (see *Run*).

## Authentication

The store currently uses **email + password** sign-in with an `httpOnly`
session cookie — this works perfectly inside the WebView (the shell shares one
cookie jar, and `server.androidScheme: 'https'` keeps cookies secure-flag
compatible). Nothing to change.

If social login is added later, know the WebView constraints:

- **Google OAuth will be blocked** — Google returns
  `403: disallowed_user_agent` for OAuth inside embedded WebViews.
- Workable patterns, in order of preference:
  1. Keep offering email/password (already the store's primary flow) in-app.
  2. Deep-link OAuth: the store sends the user to the provider with
     `redirect_uri` pointing at a store route; that route (after setting the
     session cookie server-side) redirects to `shoperic://auth/done`, which
     bounces the user back into the app (the same `appUrlOpen` listener from
     the snippet above receives it). Do **not** put tokens in the URL — use
     the httpOnly cookie.
  3. System-browser OAuth hand-off (same as 2 but without a custom scheme —
     the user reopens the app manually; worse UX).
- Supabase auth, if ever introduced for the store, follows the same rules;
  `*.supabase.co` is already allowed for its redirects.

## Offline behavior

Honest state:

- **Handled today:** `capacitor.config.ts` sets `server.errorPath:
  'offline.html'`. When the store cannot be reached (main-frame load error),
  the WebView shows the local branded `www/offline.html` — "Can't reach the
  store", a *Try again* button, and an auto-retry every 15 s (cancelled on any
  interaction). This works on Android and iOS (both bridges honor
  `errorPath`; verified in `BridgeWebViewClient` / `WebViewDelegationHandler`).
- **Not handled today:** a page that loads but loses connectivity mid-session
  (API calls failing, blank sections). The store is a remote SPA — the shell
  can't fix that. Recommended next step: the `Network` listener from the
  snippet above, driving an offline banner + retry logic in the store UI.
- **Future improvement:** migrate the shell to a local build of the store
  (`webDir` output of `next export`-style build) so first paint works offline
  and `@capacitor/network` + `CapacitorHttp` can cache/store data natively.
  Out of scope for the current thin-shell architecture.

## Building for the stores

### Android (Play Store)

1. `bun run open:android`
2. Bump versions in `android/app/build.gradle` for **every** release upload:
   ```groovy
   defaultConfig {
       versionCode 2        // +1 every upload, integer
       versionName "1.0.1"  // human-readable
   }
   ```
3. Sign the app: **Build → Generate Signed Bundle / APK… → Android App
   Bundle**. Create (or reuse) an upload keystore:
   ```bash
   keytool -genkey -v -keystore shoperic-upload.jks -alias shoperic \
     -keyalg RSA -keysize 2048 -validity 10000
   ```
   Keep the keystore + passwords safe; losing it locks you out of the listing
   unless you enroll in **Play App Signing** (recommended — let Google hold
   the signing key).
4. Target SDK: Capacitor 6 ships with `compileSdk`/`targetSdk` **34**, which
   matches current Play requirements — don't downgrade; re-check
   `android/variables.gradle` on Capacitor upgrades.
5. **Play Console privacy declarations:** the app is a WebView for the Shoperic
   store and embeds payments — declare the data the store collects (account
   info, orders/financial transaction data via Razorpay, device/app IDs as
   needed) and answer the "collects data" questions per the store's actual
   behavior. Run the pre-launch report on the internal track.
6. Test-track flow: **Internal testing** (quick QA ring) → **Closed testing**
   → **Open testing** → **Production** (staged rollout %). Each upload needs a
   bumped `versionCode`.
7. Store listing: screenshots (phone + 7"/10" tablets if you declare tablet
   support), feature graphic 1024×500, icon 512×512 (matches `assets/icon.png`
   art), privacy policy URL (the store's).

### iOS (App Store) — macOS only

1. `bun run open:ios`
2. App target → **Signing & Capabilities** → select your team; bundle ID must
   be exactly `com.shoperic.store` (matching `capacitor.config.ts`).
3. Bump the build number (Target → General → Build, e.g. `1.0.1` / `2`) for
   every TestFlight/App Store upload; version string = marketing version.
4. **Product → Archive**, validate, and upload from the Organizer to
   App Store Connect.
5. App Privacy: same answers as Android (WebView storefront, payments handled
   by Razorpay's hosted checkout). Answer the encryption export question
   (standard HTTPS-only answer: qualifies for exemption).
6. TestFlight → App Store review.

## Project structure

| Path                    | Purpose                                                                    |
| ----------------------- | -------------------------------------------------------------------------- |
| `capacitor.config.ts`   | App ID/name, store URL (`server.url`), navigation allowlist, splash/status-bar config |
| `www/index.html`        | Branded fallback page — setup instructions when `STORE_URL` is unset, auto-redirect loading state otherwise (only shown when `server.url` is not set) |
| `www/offline.html`      | Branded error page shown when the store can't be reached (`server.errorPath`) |
| `www/store-url.js`      | Generated by `scripts/sync.mjs` — the URL the fallback pages redirect to     |
| `scripts/sync.mjs`      | `bun run sync` / `sync:prod`: resolve `STORE_URL` → stamp `www/store-url.js` → `cap sync` |
| `assets/`               | Source images for `@capacitor/assets generate` (see `assets/README.md`; binaries not committed) |
| `.env.example`          | Template for the `STORE_URL` environment variable                          |
| `package.json`          | Capacitor dependencies and `sync` / `sync:prod` / `open:*` scripts          |
| `android/`, `ios/`      | Generated native projects (`bunx cap add …`) — git-ignored                  |

## Plugins in use

| Plugin                    | Why                                                                          |
| ------------------------- | ---------------------------------------------------------------------------- |
| `@capacitor/app`          | Android back-button handling (native WebView `goBack` by default), lifecycle events, `appUrlOpen` deep links |
| `@capacitor/network`      | Connectivity status/changes — usable from the store via the injected runtime  |
| `@capacitor/splash-screen`| Branded launch splash (config applied natively at launch)                     |
| `@capacitor/status-bar`   | Status bar styling (applied from store JS — see the snippet)                  |
