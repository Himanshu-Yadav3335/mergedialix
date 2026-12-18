# Mergedialix for Android

Open this directory as a Gradle project in Android Studio. Use JDK 21 (the bundled Android Studio runtime works), Android SDK 35 and build tools 35.0.0. Minimum Android version is 10 (API 29).

## Build and test

From the mobile directory in PowerShell, with ANDROID_HOME and JAVA_HOME set, run

```powershell
.\gradlew.bat :app:testDebugUnitTest :app:lintDebug :app:assembleDebug
```

The debug APK is in `app/build/outputs/apk/debug/app-debug.apk`. The default build connects to the hosted API over HTTPS. Use a real account for that environment. Phone verification requires an SMS gateway on the server. The repository's default SMS sender is a stub.

## Local sample data

For a local API listening on port 4107, enable the preview build and forward the port on a test emulator. Replace the device ID with the one from your emulator.

```powershell
$adb = Join-Path $env:ANDROID_HOME 'platform-tools\adb.exe'
$device = 'emulator-5580'
.\gradlew.bat -PlocalPreview :app:assembleDebug
& $adb -s $device reverse tcp:4107 tcp:4107
& $adb -s $device install -r app/build/outputs/apk/debug/app-debug.apk
```

The preview build uses a separate application ID ending in `.preview` and the emulator loopback address. Use sample accounts only. The two builds share an output path, so rebuild without the preview flag before distributing a debug APK for testing against the hosted service.

## Scope

- Email/password and six-digit phone verification use the API's authentication routes.
- Only the rotating refresh token persists. Android Keystore protects its encryption key. The app clears local session state even if remote logout is unavailable.
- Leads use cursor pagination. Search accepts a full phone number or part of a name. With older APIs that reject the name filter, search scans visible records one page at a time.
- Selecting a lead loads its current details. Open dialler hands the phone number to Android. The user confirms the call and any SIM selection there.
- Call sync is off by default. Open a lead, choose **Sync business calls** and grant call-log access. Only future incoming, outgoing and missed calls for selected primary numbers are eligible. Account exclusions take precedence. Use **Stop syncing this number** or **Stop all call sync** to revoke consent. Signing out clears selections.
- The app keeps a hash of each selected number, approval times, a random sync identifier and a checkpoint in private preferences. It reads the device call log when connected, so calls deleted before upload cannot be recovered. Android schedules work on log changes and periodically. Delivery can be delayed by background restrictions. No call audio is read.

If a session expires, sync pauses with its checkpoint intact. Sign in with the same company and user to resume. Signing out, switching accounts, or revoking call-log access clears selections when detected. A preview installed before account binding requires fresh approval for each number. Temporary network errors use Android's exponential retry schedule.

## Device verification

Use a test account and test numbers. Check permission denial first. After approval, make an outgoing call, receive a call and miss a call. Check the CRM for the correct direction, duration and lead. Confirm earlier calls, unrelated numbers and account exclusions stay out. Repeat offline, reconnect and check that each eligible call appears once. Stop sync and sign in as a different user to confirm selections do not carry over.
