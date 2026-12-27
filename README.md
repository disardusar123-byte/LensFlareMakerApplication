# FlareForge for Android

**Created By President Fx.**

The offline Android app version of [FlareForge](https://github.com/disardusar123-byte/LensFlareMaker). The website
lives in that repository and is not affected by anything here.

## Install on your phone (Android 10 or newer)

1. Download **[FlareForge.apk](https://github.com/disardusar123-byte/LensFlareMakerApplication/releases/latest/download/FlareForge.apk)**.
2. Open the downloaded file. If Android asks, allow your browser to install apps, then tap **Install**.
   Play Protect may warn that it does not know the developer, because the app is not from the Play Store.

The app needs no internet and asks for no permissions.

## Where exports are saved

| Export | Folder |
| --- | --- |
| MP4 video | `Movies/FlareForge` |
| PNG image | `Pictures/FlareForge` |
| `.ofp`, preset files, PNG sequence (ZIP) | `Download/FlareForge` |

## Keep updates installable (do this once)

Android only installs an update over the old app if both are signed with the same key. Add your key under
**Settings → Secrets and variables → Actions → New repository secret**:

- `KEYSTORE_BASE64`
- `KEYSTORE_PASSWORD`

Then open **Actions → Build APK → Run workflow**. Keep your own copy of both values: if they are lost, you must
uninstall the app before installing a newer one. Never commit the key to this repository.

Without the secrets every build is signed with a temporary key, so updating means uninstalling first, which deletes
presets saved in the app. **Export → All saved presets** backs them up.

## Changing the app

`web/` holds the app's pages and scripts. Any push to `main` builds a new APK, tests it on an Android emulator and
publishes it under **Releases**. Changes made to the website repository do not appear here until copied into `web/`.
`web/android-bridge.js` is only in this version: it saves files and handles the Back button.
