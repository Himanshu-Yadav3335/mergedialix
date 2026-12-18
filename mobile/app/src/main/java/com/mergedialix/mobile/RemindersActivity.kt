package com.mergedialix.mobile

import android.Manifest
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import android.os.Bundle
import android.provider.Settings
import java.time.Instant

class RemindersActivity : Screen() {
    private val app get() = application as CrmApplication
    private val reminders get() = app.reminders
    private var busy = false

    override fun onCreate(state: Bundle?) {
        super.onCreate(state)
        if (intent.data != null) detail()
    }

    override fun onResume() {
        super.onResume()
        if (!busy && intent.data == null) settings()
    }

    private fun settings(message: String? = null) {
        header().action("Back") { finish() }
        content.label("Follow-up reminders", 25, ink, true, 22)
        val enabled = reminders.enabled
        val allowed = reminders.allowed()
        val panel = content.card()
        panel.label(when {
            !allowed -> "Notifications blocked"
            enabled -> "Reminders on · " + reminders.count() + " scheduled"
            else -> "Reminders off"
        }, 18, if (allowed) blue else red, true)
        panel.label("Get an alert 15 minutes before your assigned task and another if it becomes overdue. " +
            "Tasks due within 15 minutes alert immediately. Android may delay delivery.", 15, muted, gap = 10)
        panel.label("Saved alerts work offline. Changes on other devices need a refresh. " +
            "Task details stay out of notifications.", 14, muted, gap = 10)
        if (message != null) content.label(message, 15, muted, gap = 12)
        if (!allowed) {
            if (Build.VERSION.SDK_INT >= 33 &&
                checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
                content.action("Allow notifications", true, 14) {
                    requestPermissions(arrayOf(Manifest.permission.POST_NOTIFICATIONS), 42)
                }
            }
            content.action("Notification settings", gap = 12) {
                startActivity(Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS)
                    .putExtra(Settings.EXTRA_APP_PACKAGE, packageName))
            }
        } else {
            content.action(if (enabled) "Refresh reminders" else "Enable reminders", true, 14) {
                perform({
                    if (!enabled) app.session.authorized { reminders.enable() }
                    reminders.refresh(app)
                }) { settings("Reminders refreshed.") }
            }
        }
        if (enabled) content.action("Turn off reminders", gap = 10) {
            reminders.disable()
            settings()
        }
    }

    private fun detail() {
        header().action("Close") { finish() }
        content.label("Follow-up details", 25, ink, true, 22)
        val id = intent.data?.lastPathSegment ?: return finish()
        val lead = intent.getStringExtra("leadId") ?: return finish()
        perform({ reminders.details(app, id, lead, intent.getLongExtra("due", 0)) }) { task ->
            if (task == null) {
                content.label("This reminder is no longer available.", 15, muted, gap = 16)
            } else {
                val panel = content.card()
                panel.label(task.title, 20, ink, true)
                panel.label(task.status.replaceFirstChar { it.uppercase() } + " · " +
                    reminderDate.format(Instant.ofEpochMilli(task.due)), 15, blue, true, 10)
                if (task.note.isNotBlank()) panel.label(task.note, 16, muted, gap = 14)
            }
        }
    }

    private fun <T> perform(work: () -> T, success: (T) -> Unit) {
        if (busy) return
        busy = true
        loading(true)
        app.worker.execute {
            val result = runCatching(work)
            runOnUiThread {
                if (isFinishing || isDestroyed) return@runOnUiThread
                busy = false
                loading(false)
                result.fold(success) { error ->
                    if (error is SignedOut) {
                        startActivity(Intent(this, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP))
                        finish()
                    } else if (intent.data != null) {
                        content.label("Connect to the CRM to view this task.", 15, muted, gap = 12)
                        content.action("Retry", gap = 12) { detail() }
                    } else settings("Could not refresh. Check your connection and try again.")
                }
            }
        }
    }
}
