package com.mergedialix.mobile

import android.app.AlertDialog
import android.app.DatePickerDialog
import android.app.TimePickerDialog
import android.os.Bundle
import android.text.InputFilter
import android.text.InputType
import java.time.Instant
import java.time.LocalDate
import java.time.ZonedDateTime
import java.time.format.DateTimeFormatter

class TasksActivity : CrmScreen() {
    private val dateLabel = DateTimeFormatter.ofPattern("EEE, d MMM yyyy")
    private val clock = DateTimeFormatter.ofPattern("h:mm a").withZone(taskZone)
    private lateinit var filter: TaskFilter
    private var page = TaskPage()
    private var offset = 0
    private var returnTo: (() -> Unit)? = null
    private val names = mutableMapOf<String, String>()

    override fun onCreate(state: Bundle?) {
        super.onCreate(state)
        val lead = intent.getStringExtra("leadId")
        if (lead != null) names[lead] = intent.getStringExtra("leadName").orEmpty()
        filter = TaskFilter(lead, if (lead == null) "today" else "")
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
        if (!busy) returnTo?.invoke() ?: finish()
    }

    private fun load(selection: TaskFilter, after: String? = null) {
        val position = if (after == null) 0 else scroll.scrollY
        request({ crm.api.tasks(it, selection, after) }, { message ->
            if (page.items.isNotEmpty()) notifyUser(message) else {
                header().action("Back") { finish() }
                content.label(message, 16, red, gap = 20)
                content.action("Retry", true, 12) { load(selection) }
            }
        }) { result ->
            filter = selection
            page = if (after == null) result else page.append(result)
            offset = position
            agenda()
        }
    }

    private fun agenda() {
        returnTo = null
        header().action("Back") { finish() }
        content.label(if (filter.leadId == null) "Tasks & follow-ups" else "Lead tasks", 26, ink, true, 20)
        filter.leadId?.let { content.label(names[it].orEmpty(), 16, muted, gap = 4) }
        content.row(14).apply {
            action("New task", true, weight = 1f) {
                offset = scroll.scrollY
                val lead = filter.leadId
                if (lead == null) chooseLead() else edit(lead)
            }
            action("Refresh", gap = 8) { load(filter) }
        }
        content.row(10).apply {
            action(taskRanges.getValue(filter.range) + " ▾", weight = 1f) {
                AlertDialog.Builder(this@TasksActivity).setTitle("Show tasks")
                    .setItems(taskRanges.values.toTypedArray()) { _, index ->
                        load(TaskFilter(filter.leadId, taskRanges.keys.elementAt(index)))
                    }.show()
            }
            action("Calendar", gap = 8, weight = 1f) {
                pickDay(filter.day ?: LocalDate.now(taskZone)) { load(TaskFilter(filter.leadId, day = it)) }
            }
        }
        val day = filter.day
        if (day != null) {
            content.row(10).apply {
                action("‹") { load(filter.copy(day = day.minusDays(1))) }
                label(dateLabel.format(day), 15, ink, true, 10, 1f)
                action("›") { load(filter.copy(day = day.plusDays(1))) }
            }
        }
        content.label(when (filter.range) {
            "today" -> "Remaining today · IST"
            "upcoming" -> "From tomorrow · IST"
            "overdue" -> "Past due · IST"
            else -> "Includes completed and cancelled tasks · IST"
        }, 13, muted, gap = 12)
        if (page.items.isEmpty()) content.label("No tasks in this view.", 16, muted, gap = 26)
        var lastDate: LocalDate? = null
        val now = Instant.now()
        for (item in page.items) {
            if (day == null && item.date != lastDate) {
                content.label(dateLabel.format(item.date), 15, ink, true, 20)
                lastDate = item.date
            }
            content.card(10).apply {
                val late = item.pending && item.due < now
                val status = if (late) "Overdue" else item.status.replaceFirstChar { it.uppercase() }
                label(clock.format(item.due) + " · " + status, 14, if (late) red else blue, true)
                label(item.title, 18, ink, true, 6)
                if (filter.leadId == null) names[item.leadId]?.let { label(it, 14, muted, gap = 4) }
                if (item.note.isNotEmpty()) label(item.note, 14, muted, gap = 6).maxLines = 3
                action("Task details", gap = 10) {
                    offset = scroll.scrollY
                    open(item)
                }
            }
        }
        page.cursor?.let { after -> content.action("Load more", gap = 14) { load(filter, after) } }
        scroll.post { scroll.scrollTo(0, offset) }
    }

    private fun chooseLead(term: String = "", after: String? = null) {
        request({ crm.api.leads(it, term, after) }) { result ->
            returnTo = ::agenda
            header().action("Tasks") { back() }
            content.label("Choose a lead", 24, ink, true, 18)
            content.row(12).apply {
                val field = input("Name or full phone", InputType.TYPE_CLASS_TEXT, 0, 1f)
                field.setText(term)
                action("Search", gap = 8) { chooseLead(field.text.toString().trim()) }
            }
            if (result.items.isEmpty()) content.label("No matching leads.", 15, muted, gap = 14)
            result.items.forEach { lead ->
                content.action(lead.name + " · " + lead.phone.takeLast(4), gap = 10) {
                    names[lead.id] = lead.name
                    edit(lead.id)
                }
            }
            result.cursor?.let { next -> content.action("Next leads", gap = 12) { chooseLead(term, next) } }
        }
    }

    private fun open(item: TaskItem) {
        if (names.containsKey(item.leadId)) return edit(item.leadId, item)
        request({ crm.api.detail(it, item.leadId) }, { message ->
            notifyUser(message)
            edit(item.leadId, item)
        }) { lead ->
            names[lead.id] = lead.name
            edit(item.leadId, item)
        }
    }

    private fun pickDay(day: LocalDate, selected: (LocalDate) -> Unit) {
        DatePickerDialog(this, { _, y, m, d -> selected(LocalDate.of(y, m + 1, d)) },
            day.year, day.monthValue - 1, day.dayOfMonth).show()
    }

    private fun edit(lead: String, item: TaskItem? = null) {
        returnTo = ::agenda
        header().action("Tasks") { back() }
        content.label(if (item == null) "New task" else "Task details", 26, ink, true, 20)
        content.label(names[lead] ?: "Lead unavailable", 16, muted, gap = 4)
        val form = content.card()
        if (item != null && !item.pending) {
            form.label(item.status.replaceFirstChar { it.uppercase() }, 15, blue, true)
            form.label(item.title, 20, ink, true, 8)
            form.label(dateLabel.format(item.date) + " · " + clock.format(item.due) + " IST", 14, muted, gap = 8)
            if (item.note.isNotBlank()) form.label(item.note, gap = 10)
            return
        }
        form.label("Title", 14, ink, true)
        val title = form.input("Task title", InputType.TYPE_CLASS_TEXT).apply {
            filters = arrayOf(InputFilter.LengthFilter(200))
            setText(item?.title.orEmpty())
        }
        val defaultTime = ZonedDateTime.now(taskZone).plusHours(1).withSecond(0).withNano(0)
        var due = item?.due?.atZone(taskZone) ?: filter.day?.takeIf { it > LocalDate.now(taskZone) }
            ?.atTime(10, 0)?.atZone(taskZone) ?: defaultTime
        form.label("Due date and time · IST", 14, ink, true, 16)
        val date = form.action(dateLabel.format(due), gap = 8) {}
        date.setOnClickListener {
            pickDay(due.toLocalDate()) {
                due = it.atTime(due.toLocalTime()).atZone(taskZone)
                date.text = dateLabel.format(due)
            }
        }
        val hour = form.action(clock.format(due), gap = 8) {}
        hour.setOnClickListener {
            TimePickerDialog(this, { _, h, m ->
                due = due.withHour(h).withMinute(m).withSecond(0).withNano(0)
                hour.text = clock.format(due)
            }, due.hour, due.minute, android.text.format.DateFormat.is24HourFormat(this)).show()
        }
        form.label("Note", 14, ink, true, 14)
        val note = form.input("Optional note", InputType.TYPE_CLASS_TEXT).apply {
            isSingleLine = false
            minLines = 2
            maxLines = 5
            filters = arrayOf(InputFilter.LengthFilter(2000))
            setText(item?.note.orEmpty())
        }
        form.action(if (item == null) "Create task" else "Save changes", true, 14) {
            val draft = FollowUp(lead, title.text.toString(), due.toInstant(), note.text.toString())
            val error = draft.validate(Instant.now(), item?.due)
            if (error != null) return@action notifyUser(error)
            if (item == null) {
                request({ crm.api.schedule(it, draft) }) { saved("Task created", draft.due) }
            } else {
                val changes = item.changes(draft)
                if (changes.isEmpty()) return@action notifyUser("No changes to save.")
                request({ crm.api.changeTask(it, item.id, changes) }) { saved("Task updated", draft.due) }
            }
        }
        if (item != null) {
            content.action("Mark complete", gap = 12) { confirm(item, true) }
            content.action("Cancel task", gap = 10) { confirm(item, false) }.setTextColor(red)
        }
    }

    private fun confirm(item: TaskItem, complete: Boolean) {
        val action = if (complete) "Complete" else "Cancel task"
        AlertDialog.Builder(this).setTitle(if (complete) "Complete this task?" else "Cancel this task?")
            .setMessage(item.title + "\nThis closes the task. Unsaved edits will be discarded.")
            .setNegativeButton("Go back", null).setPositiveButton(action) { _, _ ->
                request({ token ->
                    if (complete) crm.api.completeTask(token, item.id)
                    else crm.api.changeTask(token, item.id, mapOf("status" to "cancelled"))
                }) { saved(if (complete) "Task completed" else "Task cancelled") }
            }.show()
    }

    private fun saved(message: String, due: Instant? = null) {
        notifyUser(message)
        // Leave the editor before reloading so a failed read cannot resubmit a successful write.
        page = TaskPage()
        returnTo = null
        header()
        load(TaskFilter(filter.leadId, day = due?.atZone(taskZone)?.toLocalDate() ?: filter.day))
    }
}
