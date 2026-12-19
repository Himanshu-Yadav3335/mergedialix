package com.mergedialix.mobile

import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId

internal val taskZone: ZoneId = ZoneId.of("Asia/Kolkata")
internal val taskRanges = linkedMapOf(
    "today" to "Today", "upcoming" to "Upcoming", "overdue" to "Overdue", "" to "All tasks"
)

internal data class TaskFilter(val leadId: String?, val range: String = "", val day: LocalDate? = null) {
    init {
        require(range in taskRanges && (day == null || range.isEmpty()))
    }

    fun params(cursor: String?) = buildMap {
        put("limit", if (day == null) "25" else "100")
        if (leadId != null) put("leadId", leadId)
        if (range.isNotEmpty()) put("due", range)
        if (cursor != null) put("cursor", cursor)
    }
}

internal data class TaskItem(
    val id: String, val leadId: String, val title: String, val due: Instant,
    val note: String, val status: String
) {
    val pending get() = status == "pending"
    val date: LocalDate get() = due.atZone(taskZone).toLocalDate()

    fun changes(draft: FollowUp): Map<String, String?> = buildMap {
        require(pending && draft.leadId == leadId)
        if (draft.title.trim() != title) put("title", draft.title.trim())
        if (draft.due != due) put("dueAt", draft.due.toString())
        if (draft.note.trim() != note) put("note", draft.note.trim().ifEmpty { null })
    }
}

internal data class TaskPage(val items: List<TaskItem> = emptyList(), val cursor: String? = null) {
    fun append(next: TaskPage) = TaskPage((items + next.items).distinctBy { it.id }, next.cursor)
}

// The server sorts by due time then id. Skip earlier pages and stop once we pass the chosen day.
internal fun taskWindow(day: LocalDate?, cursor: String?, fetch: (String?) -> TaskPage): TaskPage {
    if (day == null) return fetch(cursor)
    var after = cursor
    val visited = mutableSetOf<String?>()
    while (true) {
        check(visited.add(after))
        val page = fetch(after)
        val matches = page.items.filter { it.date == day }
        val next = page.cursor?.takeUnless { page.items.any { it.date > day } }
        if (matches.isNotEmpty() || next == null) return TaskPage(matches, next)
        after = next
    }
}
