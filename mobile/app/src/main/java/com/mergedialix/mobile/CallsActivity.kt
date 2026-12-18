package com.mergedialix.mobile

import android.app.AlertDialog
import android.app.DatePickerDialog
import android.app.TimePickerDialog
import android.content.Intent
import android.os.Bundle
import android.text.InputFilter
import android.text.InputType
import android.widget.LinearLayout
import android.widget.Toast
import java.io.IOException
import java.time.Instant
import java.time.ZoneId
import java.time.ZonedDateTime
import java.time.format.DateTimeFormatter

class CallsActivity : Screen() {
    private val crm get() = application as CrmApplication
    private val directions = linkedMapOf("" to "All calls", "incoming" to "Incoming",
        "outgoing" to "Outgoing", "missed" to "Missed")
    private val time = DateTimeFormatter.ofPattern("d MMM yyyy · h:mm a").withZone(ZoneId.systemDefault())
    private var page = CallPage()
    private lateinit var filter: CallFilter
    private var busy = false
    private var editing = false
    private var offset = 0

    override fun onCreate(state: Bundle?) {
        super.onCreate(state)
        filter = CallFilter(intent.getStringExtra("leadId"))
        if (android.os.Build.VERSION.SDK_INT >= 33) {
            onBackInvokedDispatcher.registerOnBackInvokedCallback(
                android.window.OnBackInvokedDispatcher.PRIORITY_DEFAULT
            ) { back() }
        }
        header()
        load(filter)
    }

    @Deprecated("Back handling for Android 10–12")
    override fun onBackPressed() = back()

    private fun back() {
        if (!busy) {
            if (editing) history() else finish()
        }
    }

    private fun notifyUser(message: String) = Toast.makeText(this, message, Toast.LENGTH_LONG).show()

    private fun <T> request(work: (String) -> T, failure: (String) -> Unit = ::notifyUser,
                            done: (T) -> Unit) {
        if (busy) return
        busy = true
        loading(true)
        crm.worker.execute {
            val result = runCatching { crm.session.authorized(work) }
            runOnUiThread {
                if (isFinishing || isDestroyed) return@runOnUiThread
                busy = false
                loading(false)
                result.fold(done) { error ->
                    when (error) {
                        is SignedOut -> {
                            startActivity(Intent(this, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP))
                            finish()
                        }
                        is ApiFailure -> failure(error.message ?: "Request failed.")
                        is IOException -> failure("Check your connection and try again.")
                        else -> failure("Could not complete the request.")
                    }
                }
            }
        }
    }

    private fun load(selection: CallFilter, cursor: String? = null) {
        val position = if (cursor == null) 0 else scroll.scrollY
        request({ crm.api.calls(it, selection, cursor) }, { message ->
            if (page.items.isEmpty()) {
                header().action("Back") { finish() }
                content.label(message, 16, red, gap = 24)
                content.action("Retry", true, 14) { load(selection) }
            } else notifyUser(message)
        }) { result ->
            filter = selection
            offset = position
            page = if (cursor == null) result else page.append(result)
            history()
        }
    }

    private fun history() {
        editing = false
        header().action("Back") { finish() }
        content.label("Call history", 28, ink, true, 22)
        intent.getStringExtra("leadName")?.let { content.label(it, 16, muted, gap = 4) }
        content.row(14).apply {
            action(directions.getValue(filter.direction) + " ▾", weight = 1f) {
                AlertDialog.Builder(this@CallsActivity).setTitle("Filter by direction")
                    .setItems(directions.values.toTypedArray()) { _, index ->
                        load(filter.copy(direction = directions.keys.elementAt(index)))
                    }.show()
            }
            action("Refresh", gap = 8) { load(filter) }
        }
        if (page.items.isEmpty()) content.label("No synced calls match this filter.", 16, muted, gap = 28)
        page.items.forEach { item ->
            content.card().apply {
                summary(item)
                if (item.disposition.isNotEmpty()) label(outcomes[item.disposition] ?: item.disposition, 14, blue, true, 8)
                if (item.note.isNotBlank()) label(item.note, 14, muted, gap = 6).maxLines = 3
                action("Call details", gap = 12) {
                    offset = scroll.scrollY
                    details(item)
                }
            }
        }
        page.cursor?.let { cursor -> content.action("Load more", gap = 16) { load(filter, cursor) } }
        scroll.post { scroll.scrollTo(0, offset) }
    }

    private fun LinearLayout.summary(item: CallRecord) {
        label(directions.getValue(item.direction) + " · " + item.duration(), 15,
            if (item.direction == "missed") red else blue, true)
        label(item.phone, 20, ink, true, 6)
        label(time.format(item.startedAt), 14, muted, gap = 4)
    }

    private fun LinearLayout.noteInput(initial: String) =
        input("Optional note", InputType.TYPE_CLASS_TEXT).apply {
            isSingleLine = false
            minLines = 2
            maxLines = 5
            filters = arrayOf(InputFilter.LengthFilter(2000))
            setText(initial)
        }

    private fun details(item: CallRecord) {
        editing = true
        header().action("History") { back() }
        content.card().summary(item)
        val form = content.card()
        form.label("Disposition", 15, ink, true)
        var outcome = item.disposition
        val picker = form.action(outcomes.getValue(outcome), gap = 8) {}
        picker.setOnClickListener {
            AlertDialog.Builder(this).setTitle("Call disposition")
                .setItems(outcomes.values.toTypedArray()) { _, index ->
                    outcome = outcomes.keys.elementAt(index)
                    picker.text = outcomes.getValue(outcome)
                }.show()
        }
        form.label("Call note", 15, ink, true, 14)
        val note = form.noteInput(item.note)
        var current = item
        form.action("Save call", true, 12) {
            val changes = current.changes(outcome, note.text.toString())
            if (changes.isEmpty()) return@action notifyUser("No changes to save.")
            request({ crm.api.updateCall(it, item, changes) }) { saved ->
                current = saved
                outcome = saved.disposition
                picker.text = outcomes.getValue(outcome)
                note.setText(saved.note)
                page = page.updated(saved)
                notifyUser("Call saved.")
            }
        }
        if (item.leadId == null) {
            content.label("Follow-ups require a linked lead.", 14, muted, gap = 16)
        } else followUp(item.leadId)
    }

    private fun followUp(leadId: String) {
        val form = content.card()
        form.label("New follow-up", 19, ink, true)
        form.label("Saved separately to the linked lead.", 14, muted, gap = 4)
        val title = form.input("Task title", InputType.TYPE_CLASS_TEXT, 12).apply {
            filters = arrayOf(InputFilter.LengthFilter(200))
            setText("Call back")
        }
        var due = ZonedDateTime.now().plusHours(1).withSecond(0).withNano(0)
        val picker = form.action(time.format(due), gap = 10) {}
        picker.setOnClickListener {
            DatePickerDialog(this, { _, year, month, day ->
                TimePickerDialog(this, { _, hour, minute ->
                    due = ZonedDateTime.of(year, month + 1, day, hour, minute, 0, 0, ZoneId.systemDefault())
                    picker.text = time.format(due)
                }, due.hour, due.minute, android.text.format.DateFormat.is24HourFormat(this)).show()
            }, due.year, due.monthValue - 1, due.dayOfMonth).apply {
                datePicker.minDate = System.currentTimeMillis()
            }.show()
        }
        val note = form.noteInput("")
        form.action("Schedule follow-up", true, 12) {
            val task = FollowUp(leadId, title.text.toString(), due.toInstant(), note.text.toString())
            val error = task.validate(Instant.now())
            if (error != null) return@action notifyUser(error)
            request({ crm.api.schedule(it, task) }) {
                form.removeAllViews()
                form.label("Follow-up scheduled", 16, blue, true)
                form.label(task.title.trim() + " · " + time.format(task.due), 14, muted, gap = 6)
            }
        }
    }
}
