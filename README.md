# Osdy Code Go

Android companion for [Osdy Code Desktop](https://github.com/OsdyOrtiz/osdy-code-desktop): follow and drive its agents over Tailscale, paired by QR.

## Download

**[Download the latest APK](https://github.com/OsdyOrtiz/osdy-code-go/releases/latest)**

Every push to `main` builds a signed APK and publishes it under [Releases](https://github.com/OsdyOrtiz/osdy-code-go/releases) as `v<version>-build.<N>`. Install it on the phone (allow installs from unknown sources); newer builds install over older ones.

On launch, release builds check the latest GitHub release and show a **New version available** notice on the Desktops screen with a download button when its build number is higher than theirs. Installing the APK is still up to the user; local dev builds skip the check.

## Workspace groups

On supporting desktops, the workspaces drawer shows groups in desktop order. Tap a group name to collapse or expand it on this phone; collapsing hides every workspace in it, including the current one. The phone starts with the desktop's setting and remembers your changes separately for each desktop and group.

Use the actions button beside a workspace to create a group with it, move it, or ungroup it. **New group** above the list is a shortcut that opens the same create step for the current workspace. Use the actions button beside a group to rename it, change its badge, or delete it. Deleting a group leaves its workspaces and sessions open. Older desktops still show a flat workspace list without group actions.

You can also drag a workspace by its grip: onto another workspace to pair them in a new group, onto a group or one of its members to join it, or pull it left or onto **Ungroup workspace** to take it out; while you pull left, the **New group** shortcut shows **Ungroup workspace** and the dragged workspace. If the desktop rejects the move into a new pair, the phone deletes that pair again. Searching opens every group to show matching sessions, and dragging waits until the search is cleared.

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
