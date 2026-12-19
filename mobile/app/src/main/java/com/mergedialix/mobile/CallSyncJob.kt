package com.mergedialix.mobile

import android.Manifest
import android.app.job.JobInfo
import android.app.job.JobParameters
import android.app.job.JobScheduler
import android.app.job.JobService
import android.content.ComponentName
import android.content.Context
import android.content.pm.PackageManager
import android.os.Handler
import android.os.Looper
import android.provider.CallLog.Calls
import android.telephony.PhoneNumberUtils
import android.telephony.TelephonyManager
import java.util.UUID
import java.util.concurrent.atomic.AtomicBoolean

internal class CallSync(private val context: Context) {
    private val prefs = context.getSharedPreferences("call-sync", Context.MODE_PRIVATE)
    private val jobs = context.getSystemService(JobScheduler::class.java)
    private val periodic = 101
    private val changed = 102
    private val catchUp = 103
    private val component = ComponentName(context, CallSyncJob::class.java)
    val enabled get() = prefs.contains("device")
    val active get() = enabled && !prefs.getBoolean("paused", false)
    val owner get() = prefs.getString("owner", null)
    fun selected(phone: String) = prefs.contains(numberKey(phone))
    fun permitted() = context.checkSelfPermission(Manifest.permission.READ_CALL_LOG) ==
        PackageManager.PERMISSION_GRANTED

    private fun job(id: Int) = JobInfo.Builder(id, component)
        .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY)
        .setBackoffCriteria(30_000, JobInfo.BACKOFF_POLICY_EXPONENTIAL)

    fun watch(completedId: Int? = null) {
        // A content trigger is one-shot. Replace it before finishing to retain intervening changes.
        if (active && (completedId == changed || jobs.getPendingJob(changed) == null)) {
            jobs.schedule(job(changed).addTriggerContentUri(JobInfo.TriggerContentUri(
                Calls.CONTENT_URI, JobInfo.TriggerContentUri.FLAG_NOTIFY_FOR_DESCENDANTS
            )).build())
        }
    }

    @Synchronized fun approve(phone: String, account: String?): Boolean {
        if (!permitted() || account.isNullOrBlank()) return false
        if (enabled && owner != account) disable()
        val edit = prefs.edit()
        if (!enabled) edit.putString("device", UUID.randomUUID().toString()).putString("owner", account)
        edit.putLong(numberKey(phone), System.currentTimeMillis()).apply()
        return schedule()
    }

    @Synchronized fun restore(account: String?) {
        if (!enabled) return
        when (syncAction(owner, account, permitted())) {
            SyncAction.CLEAR -> disable()
            SyncAction.PAUSE -> pause()
            SyncAction.CONTINUE -> {
                prefs.edit().remove("paused").apply()
                if (schedule() && jobs.getPendingJob(catchUp) == null) {
                    jobs.schedule(job(catchUp).setMinimumLatency(0).build())
                }
            }
            SyncAction.RETRY -> Unit
        }
    }

    private fun schedule(): Boolean {
        if (jobs.getPendingJob(periodic) == null &&
            jobs.schedule(job(periodic).setPeriodic(900_000).setPersisted(true).build()) !=
            JobScheduler.RESULT_SUCCESS) {
            pause()
            return false
        }
        watch()
        return true
    }

    @Synchronized fun remove(phone: String) {
        prefs.edit().remove(numberKey(phone)).apply()
        if (approved().isEmpty()) disable()
    }

    @Synchronized fun disable() {
        prefs.edit().clear().apply()
        cancelJobs()
    }

    @Synchronized fun pause() {
        if (enabled) prefs.edit().putBoolean("paused", true).apply()
        cancelJobs()
    }

    private fun cancelJobs() {
        jobs.cancel(catchUp)
        jobs.cancel(changed)
        jobs.cancel(periodic)
    }

    private fun approved() = prefs.all.filterKeys { it.length == 64 }.mapValues { it.value as Long }

    private fun page(after: Long, since: Long, latest: Boolean = false): List<LogEntry> {
        check(permitted())
        val region = context.getSystemService(TelephonyManager::class.java)
            .networkCountryIso.ifBlank { "IN" }.uppercase()
        val fields = arrayOf(Calls._ID, Calls.DATE, Calls.NUMBER, Calls.TYPE, Calls.DURATION)
        val uri = Calls.CONTENT_URI.buildUpon().appendQueryParameter(Calls.LIMIT_PARAM_KEY, "100").build()
        val rows = mutableListOf<LogEntry>()
        val cursor = context.contentResolver.query(uri, fields,
            "${Calls._ID} > ? AND ${Calls.DATE} >= ?", arrayOf(after.toString(), since.toString()),
            if (latest) "${Calls.DATE} DESC, ${Calls._ID} DESC" else "${Calls._ID} ASC")
            ?: error("Call log unavailable")
        cursor.use {
            while (rows.size < 100 && it.moveToNext()) {
                val direction = when (it.getInt(3)) {
                    Calls.INCOMING_TYPE -> "incoming"
                    Calls.OUTGOING_TYPE -> "outgoing"
                    Calls.MISSED_TYPE -> "missed"
                    else -> null
                }
                val phone = it.getString(2)?.let { raw -> PhoneNumberUtils.formatNumberToE164(raw, region) }
                rows.add(LogEntry(it.getLong(0), it.getLong(1), phone, direction, it.getLong(4)))
            }
        }
        return rows
    }

    // Recheck a single selected lead without changing the background checkpoint.
    fun inspect(app: CrmApplication, lead: Lead, expected: BusinessCall?): SyncCheck =
        app.session.authorized { token ->
            val key = numberKey(lead.phone)
            val since = prefs.getLong(key, -1)
            val device = prefs.getString("device", null)
            fun allowed() = since > 0 && active && permitted() && owner != null &&
                owner == app.session.account && prefs.getLong(key, -1) == since &&
                prefs.getString("device", null) == device
            if (device == null || !allowed()) return@authorized SyncCheck(
                "Sync unavailable. Check the account, consent and permission.")
            if (app.api.detail(token, lead.id).phone != lead.phone)
                return@authorized SyncCheck("Primary number changed. Reopen this lead.")
            val excluded = app.api.exclusions(token)
            val rows = if (allowed() && lead.phone !in excluded) page(0, since, latest = true) else emptyList()
            checkLatestCall(rows, lead.phone, since, device, excluded, expected,
                history = { app.api.calls(token, CallFilter(lead.id), null).items },
                allowed = ::allowed, upload = { app.api.upload(token, listOf(it)) })
        }

    // Run on the same executor as login, refresh and logout. Never persist raw call rows.
    fun drain(app: CrmApplication, stopped: AtomicBoolean): Boolean {
        val device = prefs.getString("device", null) ?: return false
        val choices = approved()
        val since = choices.values.minOrNull() ?: return false
        fun current() = active && !stopped.get() && permitted() &&
            device == prefs.getString("device", null) && choices == approved()
        repeat(10) {
            if (!current()) return false
            val rows = app.session.authorized { token ->
                if (!current() || owner == null || owner != app.session.account) return@authorized emptyList()
                val rows = page(prefs.getLong("after", 0), since)
                if (rows.isEmpty()) return@authorized rows
                val batch = selectCalls(rows, device, choices, app.api.exclusions(token))
                if (batch.isNotEmpty() && current()) {
                    check(acknowledged(batch, app.api.upload(token, batch)))
                }
                rows
            }
            if (rows.isEmpty()) return false
            synchronized(this) {
                if (!current()) return false
                prefs.edit().putLong("after", rows.last().id).apply()
            }
            if (rows.size < 100) return false
        }
        return true
    }
}

class CallSyncJob : JobService() {
    private val running = mutableMapOf<Int, AtomicBoolean>()
    private val main = Handler(Looper.getMainLooper())

    override fun onStartJob(params: JobParameters): Boolean {
        val app = application as CrmApplication
        val sync = app.callSync
        if (!sync.active) return false
        if (!sync.permitted() || sync.owner == null) {
            sync.disable()
            return false
        }
        val stopped = AtomicBoolean()
        running[params.jobId] = stopped
        app.worker.execute {
            val result = runCatching { sync.drain(app, stopped) }
            main.post {
                if (running[params.jobId] !== stopped) return@post
                running.remove(params.jobId)
                val action = syncAction(sync.owner, app.session.account, sync.permitted(), result.exceptionOrNull())
                val retry = sync.active && (action == SyncAction.RETRY ||
                    (action == SyncAction.CONTINUE && result.getOrDefault(false)))
                if (action == SyncAction.CONTINUE && !retry) sync.watch(params.jobId)
                jobFinished(params, retry)
                if (action == SyncAction.CLEAR) sync.disable()
                if (action == SyncAction.PAUSE) sync.pause()
            }
        }
        return true
    }

    override fun onStopJob(params: JobParameters): Boolean {
        running.remove(params.jobId)?.set(true)
        return true
    }
}
