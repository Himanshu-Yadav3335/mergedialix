package com.mergedialix.mobile

import java.time.Instant

internal val outcomes = linkedMapOf(
    "" to "No disposition", "connected" to "Connected", "not_reachable" to "Not reachable",
    "busy" to "Busy", "interested" to "Interested", "not_interested" to "Not interested",
    "callback" to "Call back"
)

internal data class CallFilter(val leadId: String?, val direction: String = "") {
    fun params(cursor: String?) = buildMap {
        put("limit", "25")
        if (leadId != null) put("leadId", leadId)
        if (direction.isNotEmpty()) put("direction", direction)
        if (cursor != null) put("cursor", cursor)
    }
}

internal data class CallRecord(
    val id: String, val leadId: String?, val phone: String, val direction: String,
    val startedAt: Instant, val seconds: Int, val disposition: String, val note: String,
    val deviceCallId: String = ""
) {
    fun changes(outcome: String, text: String): Map<String, String?> = buildMap {
        val clean = text.trim()
        require(outcome in outcomes && clean.length <= 2000)
        if (outcome != disposition) put("disposition", outcome.ifBlank { null })
        if (clean != note) put("note", clean.ifBlank { null })
    }

    fun duration() = if (seconds < 60) "${seconds}s" else "${seconds / 60}m ${seconds % 60}s"
}

internal data class CallPage(val items: List<CallRecord> = emptyList(), val cursor: String? = null) {
    fun append(next: CallPage) = CallPage((items + next.items).distinctBy { it.id }, next.cursor)
    fun updated(call: CallRecord) = copy(items = items.map { if (it.id == call.id) call else it })
}

internal data class FollowUp(val leadId: String, val title: String, val due: Instant, val note: String) {
    fun validate(now: Instant, originalDue: Instant? = null): String? = when {
        leadId.isBlank() -> "A linked lead is required."
        title.trim().length !in 1..200 -> "Enter a title of up to 200 characters."
        note.trim().length > 2000 -> "Use up to 2,000 characters for the note."
        due != originalDue && due <= now -> "Choose a future date and time."
        else -> null
    }

    fun fields() = buildMap {
        put("leadId", leadId)
        put("title", title.trim())
        put("dueAt", due.toString())
        if (note.isNotBlank()) put("note", note.trim())
    }
}
