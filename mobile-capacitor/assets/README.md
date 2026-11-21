# App assets (icons & splash)

Source images for `npx @capacitor/assets generate`. **No binaries are committed
to this repo** (`assets/*.png` etc. are git-ignored by default — remove that
rule in `.gitignore` if you'd rather track the sources). Create these two
files once, generate, and keep them somewhere safe (they regenerate all native
densities):

## Create these files

| File          | Size        | Content                                                        |
| ------------- | ----------- | -------------------------------------------------------------- |
| `icon.png`    | 1024×1024   | App icon, no rounded corners / no transparency (stores mask it) |
| `splash.png`  | 2732×2732   | Splash artwork, centered — the generator pads it with background |

Brand guidelines:

- Background / base color: **`#ea580c`** (Shoperic orange)
- Wordmark / foreground: white (`#ffffff`)
- Keep ~10% safe margin on all sides (icons get cropped to circles/squircles)

## Generate native assets

After `npx cap add android` / `npx cap add ios` (or whenever the artwork
changes):

```bash
npx @capacitor/assets generate --assetPath assets --iconBackgroundColor '#ea580c' --splashBackgroundColor '#ea580c'
```

This writes `android/app/src/main/res/**` (all mipmap densities + splash) and
`ios/App/App/Assets.xcassets/**`, then re-run `bun run sync` (or `npx cap sync`)
to pick them up.

Notes:

- On **Android 12+** the system splash shows the adaptive launcher icon over a
  `windowSplashScreenBackground` — set that color to `#ea580c` in
  `android/app/src/main/res/values/styles.xml`.
- **iOS (macOS only):** Xcode 15+ is required for the 1024 pt marketing icon.
