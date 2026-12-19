package com.mergedialix.mobile

import java.time.Instant

internal const val ADVANCE_MS = 15 * 60_000L
internal const val DAY_MS = 86_400_000L

internal data class ReminderTask(
    val id: String, val leadId: String, val account: String, val due: Long,
    val status: String, val title: String, val note: String
)

internal enum class AlertStage { WAITING, SOON, OVERDUE }

// Only this compact schedule is stored on the device. Fetch the text after authentication.
internal data class ReminderSlot(val leadId: String, val due: Long, val stage: AlertStage = AlertStage.WAITING) {
    fun encode() = "$leadId|$due|${stage.name}"

    companion object {
        fun decode(value: String): ReminderSlot {
            val (lead, due, stage) = value.split('|')
            return ReminderSlot(lead, due.toLong(), AlertStage.valueOf(stage))
        }
    }

    fun next(): Long? = when (stage) {
        AlertStage.WAITING -> due - ADVANCE_MS
        AlertStage.SOON -> due
        AlertStage.OVERDUE -> null
    }

    fun alert(now: Long): AlertStage? = when {
        now >= due + DAY_MS || stage == AlertStage.OVERDUE -> null
        now >= due -> AlertStage.OVERDUE
        now >= due - ADVANCE_MS && stage == AlertStage.WAITING -> AlertStage.SOON
        else -> null
    }
}

internal fun planReminder(task: ReminderTask, owner: String, enabledAt: Long, now: Long,
                          previous: ReminderSlot?): ReminderSlot? {
    if (task.status != "pending" || task.account != owner || task.due <= enabledAt ||
        now >= task.due + DAY_MS) return null
    return previous?.takeIf { it.due == task.due && it.leadId == task.leadId }
        ?: ReminderSlot(task.leadId, task.due)
}

internal fun reminderTime(value: String) = Instant.parse(value).toEpochMilli()
