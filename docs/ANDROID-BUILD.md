# NEON RUSH ARENA 2.0 — Free Android APK & AAB Guide

## Included Android Wrapper (`android/`)

- Package: `in.neonrush.arena` (`versionCode: 2`, `versionName: 2.0.0`, minSdk 26 / Android 8+, targetSdk 35).
- Features:
  - Immersive sticky fullscreen + keep-screen-on during racing.
  - Automatic landscape lock for `/race`, `/player`, `/spectator`, and `/` host modes.
  - Safe `onPause` / `onResume` WebView lifecycle management.
  - HTTPS-only strict origin guard (`usesCleartextTraffic="false"`, mixed content blocked).
  - Launcher menu for 3D Independent Racer, Wireless Controller Pad, Garage & Account, Spectator Live, and Host.

## Option 1 — Build Free APK with Command-Line Tools (`android/build.sh`)

Requires free OpenJDK 21, Android SDK Build Tools 35, API 35 `android.jar`, Eclipse ECJ 3.38, and `zip`:

```sh
export BT=/path/to/android-sdk/build-tools/35.0.0
export PLATFORM=/path/to/android-sdk/platforms/android-35/android.jar
export ECJ=/path/to/ecj-3.38.0.jar
bash android/build.sh
```

Output: `android/NeonRush.apk` (signed with a temporary demo key — replace with your own persistent release keystore via `keytool -genkeypair` before distribution).

## Option 2 — Production AAB for Play Store (100% Free Android Studio / Gradle)

To generate a Play Store `.aab` bundle using free Android Studio or Gradle:
1. Initialize a standard Gradle wrapper or Capacitor Android project (`npx @capacitor/cli init` + `npx cap add android`).
2. Copy `android/Arena.java` and `android/AndroidManifest.xml` permissions/flags into `android/app/src/main/`.
3. Build signed bundle: `./gradlew bundleRelease`.
4. Never commit `.jks` / `.keystore` signing keys or keystore passwords to git.
