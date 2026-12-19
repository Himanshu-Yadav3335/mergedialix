package com.mergedialix.mobile

import android.Manifest
import android.app.AlarmManager
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.job.JobInfo
import android.app.job.JobParameters
import android.app.job.JobScheduler
import android.app.job.JobService
import android.content.BroadcastReceiver
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import org.json.JSONObject
import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter

internal fun JSONObject.reminderTask() = ReminderTask(
    getString("id"), getString("leadId"), getString("companyId") + "/" + getString("assignedTo"),
    reminderTime(getString("dueAt")), getString("status"), getString("title"),
    if (isNull("note")) "" else getString("note")
)

internal const val CHANNEL = "follow-ups"
private const val JOB = 210
private const val NOTICE = 211
private const val PREFIX = "task:"
private const val ALARM_ACTION = "com.mergedialix.mobile.FOLLOW_UP_ALARM"
private const val FLAGS = PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
internal val reminderDate: DateTimeFormatter =
    DateTimeFormatter.ofPattern("d MMM, h:mm a").withZone(ZoneId.systemDefault())

internal class ReminderStore(private val context: Context) {
    private val prefs = context.getSharedPreferences("follow-up-reminders", Context.MODE_PRIVATE)
    private val alarms = context.getSystemService(AlarmManager::class.java)
    private val notices = context.getSystemService(NotificationManager::class.java)
    private val jobs = context.getSystemService(JobScheduler::class.java)
    private val alarm = PendingIntent.getBroadcast(context, 0,
        Intent(context, ReminderReceiver::class.java).setAction(ALARM_ACTION), FLAGS)
    private val owner get() = prefs.getString("owner", null)
    @Volatile private var account: String? = null
    val enabled get() = owner != null

    init {
        notices.createNotificationChannel(NotificationChannel(CHANNEL, "Follow-up reminders",
            NotificationManager.IMPORTANCE_DEFAULT))
    }

    fun allowed() = notices.areNotificationsEnabled() &&
        notices.getNotificationChannel(CHANNEL)?.importance != NotificationManager.IMPORTANCE_NONE

    @Synchronized fun identify(identity: String) {
        if (enabled && owner != identity) disable()
        account = identity
    }

    @Synchronized fun signOut() {
        account = null
        disable()
    }

    private fun slots() = prefs.all.filterKeys { it.startsWith(PREFIX) }
        .mapKeys { it.key.removePrefix(PREFIX) }.mapValues { ReminderSlot.decode(it.value as String) }

    fun count() = slots().values.count { it.stage != AlertStage.OVERDUE }

    @Synchronized fun disable() {
        alarms.cancel(alarm)
        jobs.cancel(JOB)
        slots().keys.forEach { notices.cancel(it, NOTICE) }
        prefs.edit().clear().apply()
    }

    @Synchronized fun enable() {
        check(allowed())
        val identity = account ?: throw SignedOut()
        if (!enabled) prefs.edit().putString("owner", identity)
            .putLong("since", System.currentTimeMillis()).apply()
        ensureJob()
    }

    private fun ensureJob() {
        if (jobs.getPendingJob(JOB) == null) {
            val job = JobInfo.Builder(JOB, ComponentName(context, ReminderJob::class.java))
                .setPeriodic(900_000).setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY)
                .setPersisted(true).build()
            check(jobs.schedule(job) == JobScheduler.RESULT_SUCCESS)
        }
    }

    fun refresh(app: CrmApplication) {
        val identity = owner ?: return
        val since = prefs.getLong("since", 0)
        val tasks = mutableListOf<ReminderTask>()
        app.session.authorized { token ->
            check(account == identity)
            tasks.clear()
            app.api.reminderTasks(token) { row ->
                if (row.account == identity && row.status == "pending" && row.due > since) tasks.add(row)
                true
            }
        }
        // Replace the schedule only after every page succeeded. Failed refreshes retain offline alerts.
        synchronized(this) {
            if (owner != identity || account != identity || prefs.getLong("since", 0) != since) return
            val old = slots()
            val now = System.currentTimeMillis()
            val updated = mutableMapOf<String, ReminderSlot>()
            tasks.forEach { task ->
                planReminder(task, identity, since, now, old[task.id])?.let { updated[task.id] = it }
            }
            reconcile(old, updated, now)
        }
    }

    @Synchronized fun changed(task: ReminderTask) {
        val identity = owner ?: return
        if (identity != account) return
        val old = slots()
        val updated = old.toMutableMap()
        val now = System.currentTimeMillis()
        val slot = planReminder(task, identity, prefs.getLong("since", 0), now, old[task.id])
        if (slot == null) updated.remove(task.id) else updated[task.id] = slot
        reconcile(old, updated, now)
    }

    @Synchronized fun tick() {
        if (!enabled) return
        val old = slots()
        reconcile(old, old.toMutableMap(), System.currentTimeMillis())
    }

    private fun reconcile(old: Map<String, ReminderSlot>, updated: MutableMap<String, ReminderSlot>, now: Long) {
        if (!allowed()) {
            disable()
            return
        }
        val edit = prefs.edit()
        updated.entries.removeAll { now >= it.value.due + DAY_MS }
        for ((id, slot) in old) {
            if (updated[id] != slot) {
                notices.cancel(id, NOTICE)
                edit.remove(PREFIX + id)
            }
        }
        var next = Long.MAX_VALUE
        for ((id, slot) in updated) {
            val stage = slot.alert(now)
            val current = if (stage == null) slot else slot.copy(stage = stage)
            if (stage != null) post(id, current, now)
            if (current != old[id]) edit.putString(PREFIX + id, current.encode())
            next = minOf(next, current.next() ?: (current.due + DAY_MS))
        }
        edit.apply()
        if (next == Long.MAX_VALUE) alarms.cancel(alarm)
        else alarms.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, next, alarm)
        ensureJob()
    }

    private fun post(id: String, slot: ReminderSlot, now: Long) {
        if (Build.VERSION.SDK_INT >= 33 && context.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS)
            != PackageManager.PERMISSION_GRANTED) return
        val link = Intent(context, RemindersActivity::class.java)
            .setData(Uri.Builder().scheme("mergedialix").authority("reminder").appendPath(id).build())
            .putExtra("leadId", slot.leadId).putExtra("due", slot.due)
        val notification = Notification.Builder(context, CHANNEL)
            .setSmallIcon(R.drawable.ic_reminder)
            .setContentTitle(if (slot.stage == AlertStage.SOON) "Follow-up due soon" else "Follow-up overdue")
            .setContentText("Due " + reminderDate.format(Instant.ofEpochMilli(slot.due)) + " · Tap for details")
            .setVisibility(Notification.VISIBILITY_PRIVATE)
            .setTimeoutAfter(slot.due + DAY_MS - now)
            .setAutoCancel(true)
            .setContentIntent(PendingIntent.getActivity(context, 0, link, FLAGS)).build()
        notices.notify(id, NOTICE, notification)
    }

    fun details(app: CrmApplication, id: String, leadId: String, due: Long): ReminderTask? {
        val identity = owner ?: return null
        if (slots()[id]?.due != due || slots()[id]?.leadId != leadId) return null
        return app.session.authorized { token ->
            if (account != identity || owner != identity) return@authorized null
            var match: ReminderTask? = null
            app.api.reminderTasks(token, leadId = leadId) { row ->
                if (row.id == id && row.account == identity) match = row
                match == null
            }
            match?.let { changed(it) }
            match
        }
    }
}

class ReminderReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        when (intent.action) {
            ALARM_ACTION, Intent.ACTION_BOOT_COMPLETED, Intent.ACTION_MY_PACKAGE_REPLACED,
            Intent.ACTION_TIME_CHANGED -> (context.applicationContext as CrmApplication).reminders.tick()
        }
    }
}

class ReminderJob : JobService() {
    @Volatile private var running: JobParameters? = null
    override fun onStartJob(params: JobParameters): Boolean {
        val app = application as CrmApplication
        if (!app.reminders.enabled) return false
        running = params
        app.worker.execute {
            val result = runCatching { app.reminders.refresh(app) }
            if (running === params) jobFinished(params, result.isFailure && app.reminders.enabled)
        }
        return true
    }

    override fun onStopJob(params: JobParameters): Boolean {
        running = null
        return true
    }
}
