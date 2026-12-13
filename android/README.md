# android/

An Android project skeleton for a Capacitor shell around the web app.
**Dormant scaffold: it cannot be built as it stands.**

## Why it is dormant

Checked against the repo:

- `package.json` has no `@capacitor/*` dependency and no Capacitor script, yet
  `app/src/main/java/com/babinrentals/os/MainActivity.java` extends `com.getcapacitor.BridgeActivity`.
  That class is not available to this project, so it will not compile.
- `app/build.gradle` does not depend on Capacitor either.
- There is no top-level Gradle setup (`settings.gradle`, root `build.gradle`, wrapper) and no
  `proguard-rules.pro`, which `app/build.gradle` names for release builds.
- No CI workflow in `../.github/workflows/` builds Android.

## What is in it

Five tracked files:

| File | What it holds |
|---|---|
| `app/build.gradle` | Application id `com.babinrentals.os`, min SDK 26, target SDK 34, version 0.1.0, AndroidX Security (Keystore-backed encrypted preferences). |
| `app/src/main/AndroidManifest.xml` | App manifest. |
| `app/src/main/java/com/babinrentals/os/MainActivity.java` | `BridgeActivity` subclass whose `onCreate` only calls `super`. |
| `app/src/main/res/values/strings.xml`, `styles.xml` | Strings and theme. |

The matching Capacitor settings are in [`../capacitor.config.ts`](../capacitor.config.ts): app id
`com.babinrentals.os`, web directory `dist`, no cleartext traffic, no mixed content, WebView debugging off.

## Where the app already expects it

`src/lib/secureStorage.ts` has a Capacitor Keystore adapter chosen when `Capacitor.isNativePlatform()`
is true (or `Capacitor.getPlatform()` is not `web`), covered by `src/lib/__tests__/secureStorage.test.ts` with a fake `Capacitor`. Nothing in this repo builds an
Android app that would run it.

For what is planned or decided about a mobile app, see [`../PLAN.md`](../PLAN.md) and
[`../docs/CURRENT_STATE.md`](../docs/CURRENT_STATE.md). A feasibility note is at
[`../docs/platform/CAPACITOR_ANDROID_FEASIBILITY.md`](../docs/platform/CAPACITOR_ANDROID_FEASIBILITY.md).
