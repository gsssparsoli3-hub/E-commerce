import type { CapacitorConfig } from '@capacitor/cli';

/**
 * Base URL of the deployed Shoperic store (../user-portal).
 *
 * Resolution order (see scripts/sync.mjs, which wires all of this up):
 *   1. STORE_URL environment variable (.env is supported via `bun run sync`)
 *   2. unset → `server.url` is omitted and the app boots the local www/
 *      page, which explains how to configure it (www/index.html)
 *
 * Never hardcode a production URL here — keep it env-driven so the same
 * config works for staging and production builds.
 */
const RAW_STORE_URL = (process.env.STORE_URL ?? '').trim();

// Fail fast at `cap sync` time (not on a device) on a malformed URL.
if (RAW_STORE_URL && !/^https?:\/\//i.test(RAW_STORE_URL)) {
  throw new Error(
    `[capacitor.config.ts] STORE_URL must start with http:// or https:// (got "${RAW_STORE_URL}")`,
  );
}

const STORE_URL = RAW_STORE_URL || null;

// Plain-HTTP URLs (local dev server) require cleartext on Android. Derived
// from the URL so an https:// production build can never ship with it on.
const IS_DEV_HTTP_URL = !!STORE_URL && STORE_URL.startsWith('http://');

const STORE_HOST = STORE_URL ? new URL(STORE_URL).hostname : null;

const config: CapacitorConfig = {
  appId: 'com.shoperic.store',
  appName: 'Shoperic',
  webDir: 'www',

  // Brand orange for the native launch frame, painted before any web
  // content loads (pairs with the splash screen config below).
  backgroundColor: '#ea580c',

  server: {
    // When STORE_URL is set, the WebView loads the live store. When it is
    // unset the key is omitted and the local www/ setup page is shown.
    ...(STORE_URL ? { url: STORE_URL } : {}),

    // Only ever true for http:// dev URLs — see IS_DEV_HTTP_URL above.
    cleartext: IS_DEV_HTTP_URL,

    // Branded error page (www/offline.html), served from the local bundle
    // when the store cannot be reached (main-frame load errors).
    errorPath: 'offline.html',

    // https origin for the local server → cookies, localStorage and secure
    // contexts behave like a real website. This is the Capacitor 6 default;
    // set explicitly so an upgrade can never silently change it.
    androidScheme: 'https',

    // Top-level navigations that stay INSIDE the WebView. Any host NOT
    // matching these patterns opens in the system browser instead (see
    // README → "Payments" for what that means for bank/UPI flows).
    allowNavigation: [
      // The store itself + its subdomains
      ...(STORE_HOST ? [STORE_HOST, `*.${STORE_HOST}`] : []),
      // Razorpay checkout: `*.razorpay.com` covers checkout.razorpay.com
      // (checkout.js modal + hosted checkout redirects), api.razorpay.com
      // and the telemetry hosts the checkout script talks to.
      '*.razorpay.com',
      // Supabase project subdomains (<ref>.supabase.co) — storage/image
      // redirects and any future Supabase-auth flows stay in-app.
      '*.supabase.co',
    ],
  },

  plugins: {
    // Launch splash — read natively at app start by @capacitor/splash-screen.
    // Note: on Android 12+ the system splash shows the app icon over the
    // window background; these options apply to the pre-Android-12 splash
    // and to programmatic SplashScreen.show() calls.
    SplashScreen: {
      launchShowDuration: 1500,
      backgroundColor: '#ea580c',
      showSpinner: true,
      spinnerColor: '#ffffff',
    },
    // Canonical brand values for the status bar. NOTE: @capacitor/status-bar
    // 6.x does not apply this block automatically at launch (verified
    // against the plugin source) — apply it from store JS via the injected
    // Capacitor runtime, or set native styles (README → "Launch frame").
    StatusBar: {
      style: 'DARK', // light text — correct over the orange #ea580c
      backgroundColor: '#ea580c',
      overlaysWebView: false,
    },
  },
};

export default config;
