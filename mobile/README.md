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

Open **Tasks & follow-ups** from Leads or **Lead tasks** on a lead. Today lists remaining pending tasks until midnight in India. Overdue includes earlier pending tasks from today. Upcoming starts tomorrow. Use **All tasks** or **Calendar** to include completed and cancelled records. Task dates and times use IST.

Select **New task** and choose a lead, or start from a lead to link it directly. Open **Task details** to edit, reschedule, complete or cancel. Closed tasks are read-only. Saving requires a connection. This slice does not include push reminders.

Open **Call history** from Leads for all visible calls or from a lead for that lead's calls. Filter by direction, then open **Call details**. Save the disposition and note with **Save call**. Clear the note or choose **No disposition** to remove an existing value. **Schedule follow-up** creates a separate task on a linked lead using the device's local date and time. These actions require a connection.


- Email/password and six-digit phone verification use the API's authentication routes.
- Only the rotating refresh token persists. Android Keystore protects its encryption key. The app clears local session state even if remote logout is unavailable.
- Leads use cursor pagination. Search accepts a full phone number or part of a name. With older APIs that reject the name filter, search scans visible records one page at a time.
- Selecting a lead loads its current details. Open dialler hands the phone number to Android. The user confirms the call and any SIM selection there.
- The app requests internet access only. Call-log sync and offline queues are deferred.
