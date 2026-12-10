# Osdy Code Go

Android companion for [Osdy Code Desktop](https://github.com/OsdyOrtiz/osdy-code-desktop): follow and drive its agents over Tailscale, paired by QR.

## Download

**[Download the latest APK](https://github.com/OsdyOrtiz/osdy-code-go/releases/latest)**

Every push to `main` builds a signed APK and publishes it under [Releases](https://github.com/OsdyOrtiz/osdy-code-go/releases) as `v<version>-build.<N>`. Install it on the phone (allow installs from unknown sources); newer builds install over older ones.

On launch, release builds check the latest GitHub release and show a **New version available** notice on the Desktops screen with a download button when its build number is higher than theirs. Installing the APK is still up to the user; local dev builds skip the check.

## Development

```bash
npm install
npm run android     # local dev build on a phone over adb (JDK 17, Android SDK 37, NDK 27.1.12297006)
npm run typecheck
npm test
```

`google-services.json` (Firebase, for push notifications) stays local and is git-ignored.

## Releases

`.github/workflows/release.yml` runs typecheck and tests, then `expo prebuild` and `assembleRelease`, and publishes the APK. It needs these repository secrets:

| Secret | Content |
| --- | --- |
| `ANDROID_KEYSTORE_BASE64` | Release keystore (`.jks`), base64 |
| `ANDROID_KEYSTORE_PASSWORD` | Keystore password |
| `ANDROID_KEY_ALIAS` | Key alias |
| `ANDROID_KEY_PASSWORD` | Key password |
| `GOOGLE_SERVICES_JSON_BASE64` | `google-services.json`, base64 |

Keep the keystore safe: losing it means future APKs can no longer install over existing ones.
