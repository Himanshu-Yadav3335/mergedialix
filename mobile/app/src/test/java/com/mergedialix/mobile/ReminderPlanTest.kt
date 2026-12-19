package com.mergedialix.mobile

import org.junit.Assert.*
import org.junit.Test
import java.time.Instant

class ReminderPlanTest {
    private val due = Instant.parse("2026-12-18T09:30:00Z").toEpochMilli()
    private val task = ReminderTask("id", "lead", "team/rep", due, "pending", "Sensitive", "Private")
    private val slot = ReminderSlot(task.leadId, due)
    private fun plan(row: ReminderTask, old: ReminderSlot? = slot) =
        planReminder(row, task.account, due - DAY_MS, due - 1, old)

    @Test fun startsExactlyFifteenMinutesBeforeDue() {
        assertEquals(900000L, due - slot.next()!!)
        assertNull(slot.alert(due - ADVANCE_MS - 1))
        assertEquals(AlertStage.SOON, slot.alert(due - ADVANCE_MS))
    }

    @Test fun delayedAlarmSkipsStaleAdvanceAlert() {
        assertEquals(AlertStage.OVERDUE, slot.alert(due))
        assertEquals(AlertStage.OVERDUE, slot.alert(due + 1))
        assertNull(slot.alert(due + DAY_MS))
    }

    @Test fun repeatedRefreshDoesNotReplayEitherStage() {
        val soon = slot.copy(stage = AlertStage.SOON)
        assertEquals(soon, plan(task.copy(title = "New title"), soon))
        assertNull(soon.alert(due - 1))
        assertEquals(due, soon.next())
        assertEquals(AlertStage.OVERDUE, soon.alert(due))
        val late = slot.copy(stage = AlertStage.OVERDUE)
        assertNull(late.alert(due + 100))
        assertNull(late.next())
    }

    @Test fun reschedulingResetsDelivery() {
        val updated = plan(task.copy(due = due + DAY_MS), slot.copy(stage = AlertStage.SOON))
        assertEquals(slot.copy(due = due + DAY_MS), updated)
    }

    @Test fun closedAndReassignedTasksAreRemoved() {
        for (status in listOf("completed", "cancelled")) assertNull(plan(task.copy(status = status)))
        assertNull(plan(task.copy(account = "team/other")))
        assertNull(plan(task.copy(account = "other/rep")))
    }

    @Test fun optInDoesNotNotifyAboutOldTasks() {
        assertNull(planReminder(task, task.account, due, due + 1, null))
        assertNull(planReminder(task, task.account, due - 1, due + DAY_MS, slot))
    }

    @Test fun diskScheduleContainsNoTitleNoteOrAccount() {
        val encoded = slot.encode()
        assertFalse(encoded.contains(task.title))
        assertFalse(encoded.contains(task.note))
        assertFalse(encoded.contains(task.account))
        assertEquals(slot, ReminderSlot.decode(encoded))
    }

    @Test fun offsetsDescribeTheSameMoment() {
        assertEquals(due, reminderTime("2026-12-18T15:00:00+05:30"))
    }
}
