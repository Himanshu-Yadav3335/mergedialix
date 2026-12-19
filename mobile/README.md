# Mergedialix for Android

Open this directory as a Gradle project in Android Studio. Use JDK 21 (the bundled Android Studio runtime works), Android SDK 35 and build tools 35.0.0. Minimum Android version is 10 (API 29).

## Build and test

From the mobile directory in PowerShell, with ANDROID_HOME and JAVA_HOME set, run

```powershell
.\gradlew.bat :app:testDebugUnitTest :app:lintDebug :app:assembleDebug
```

The debug APK is in `app/build/outputs/apk/debug/app-debug.apk`. The default build connects to the hosted API over HTTPS. Use a real account for that environment. Phone verification requires an SMS gateway on the server. The repository's default SMS sender is a stub.

## Company pilot

Run `./gradlew -PpilotRelease :app:assembleRelease` from this directory for the unsigned hosted pilot. Sign the APK with the dedicated pilot key outside the repository. Verify its signature before sharing. Keep the same key for future updates and increment the version code.

**Mergedialix Pilot** uses the production API and a separate app ID ending in `.pilot`. Sign in and opt in again. Only one app on each phone should sync a given number. Stop sync in the debug app first after confirming all pending calls have arrived, since the two installations generate separate device IDs.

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

On **Leads**, tap **+ New Lead**. Enter a name and primary phone number, optionally add email and source, then choose a company status. **Save lead** creates the record online under your account. Refresh the website's Leads list to see it. Duplicate numbers leave the form open. To opt in to future business calls, select **Sync business calls** on the saved lead and review the consent prompt.

Open **Tasks & follow-ups** from Leads or **Lead tasks** on a lead. Today lists remaining pending tasks until midnight in India. Overdue includes earlier pending tasks from today. Upcoming starts tomorrow. Use **All tasks** or **Calendar** to include completed and cancelled records. Task dates and times use IST.

Select **New task** and choose a lead, or start from a lead to link it directly. Open **Task details** to edit, reschedule, complete or cancel. Closed tasks are read-only. Saving requires a connection. This slice does not include push reminders.

### Local follow-up reminders

Open **Follow-up reminders** on the Leads screen. Allow notifications if prompted, then select **Enable reminders**. Only pending tasks assigned to the signed-in user and due after opt-in are eligible. The app targets 15 minutes before the due time. Tasks already inside that window alert immediately. A second alert replaces the first if the task is still pending when due. Alerts expire after 24 hours. Android power management can delay delivery.

Task writes on this device update the schedule immediately. The app also refreshes on initial lead load, on request and through a periodic online job. Changes elsewhere can leave an outdated alert until refresh. Refresh scans the paginated task list, so large histories may take longer. Alarms use the last saved schedule offline and are restored on reboot. Tap a reminder while connected to fetch the current task details.

Private preferences retain account, task and lead identifiers, timing and delivery state. Notifications omit customer details, task titles and notes. Turning reminders off, signing out, switching accounts or detecting session expiry clears the schedule and notifications. This feature uses local Android alarms. Server push and assignment notifications are still pending.

### Other features

Open **Call history** from Leads for all visible calls or from a lead for that lead's calls. Filter by direction, then open **Call details**. Save the disposition and note with **Save call**. Clear the note or choose **No disposition** to remove an existing value. **Schedule follow-up** creates a separate task on a linked lead using the device's local date and time. These actions require a connection.

- Email/password and six-digit phone verification use the API's authentication routes.
- Only the rotating refresh token persists. Android Keystore protects its encryption key. The app clears local session state even if remote logout is unavailable.
- Leads use cursor pagination. Search accepts a full phone number or part of a name. With older APIs that reject the name filter, search scans visible records one page at a time.
- Selecting a lead loads its current details. Open dialler hands the phone number to Android. The user confirms the call and any SIM selection there.
- Call sync is off by default. Open a lead, choose **Sync business calls** and grant call-log access. Only future incoming, outgoing and missed calls for selected primary numbers are eligible. Account exclusions take precedence. Use **Stop syncing this number** or **Stop all call sync** to revoke consent. Signing out clears selections.
- The app keeps a hash of each selected number, approval times, a random sync identifier and a checkpoint in private preferences. It reads the device call log when connected, so calls deleted before upload cannot be recovered. Android schedules work on log changes and periodically. Delivery can be delayed by background restrictions. No call audio is read.

If a session expires, sync pauses with its checkpoint intact. Sign in with the same company and user to resume. Signing out, switching accounts, or revoking call-log access clears selections when detected. A preview installed before account binding requires fresh approval for each number. Temporary network errors use Android's exponential retry schedule.

## Device verification

On an approved lead, **Check sync status** compares the newest primary-number match in the last 100 Android call records since approval with the latest 25 calls for that lead. Checking does not upload calls. **Retry this call** rechecks the displayed call, account, permission and exclusions, then sends only that call with its original device ID. It leaves the background checkpoint unchanged. Check again to confirm the lead link.

Use a test account and test numbers. Check permission denial first. After approval, make an outgoing call, receive a call and miss a call. Check the CRM for the correct direction, duration and lead. Confirm earlier calls, unrelated numbers and account exclusions stay out. Repeat offline, reconnect and check that each eligible call appears once. Stop sync and sign in as a different user to confirm selections do not carry over.
