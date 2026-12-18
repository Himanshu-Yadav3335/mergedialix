package com.mergedialix.mobile

import org.junit.Assert.*
import org.junit.Test
import java.time.Instant
import java.time.LocalDate

class TaskAgendaTest {
    private val day = LocalDate.parse("2026-12-18")
    private val midnight = Instant.parse("2026-12-17T18:30:00Z")
    private val task = TaskItem("a", "lead", "Call", midnight, "Note", "pending")
    private val draft = FollowUp("lead", "Call", midnight, "Note")

    @Test fun rangesPreserveLeadAndCursor() {
        for (range in listOf("today", "overdue", "upcoming")) {
            assertEquals(mapOf("limit" to "25", "leadId" to "lead", "due" to range, "cursor" to "next"),
                TaskFilter("lead", range).params("next"))
        }
        assertEquals(mapOf("limit" to "25"), TaskFilter(null).params(null))
        assertEquals(mapOf("limit" to "100"), TaskFilter(null, day = day).params(null))
    }

    @Test fun calendarIncludesClosedTasksWithinExactIstDay() {
        val end = midnight.plusSeconds(86400)
        val last = task.copy(id = "b", status = "completed", due = end.minusMillis(1))
        val result = taskWindow(day, null) {
            TaskPage(listOf(task.copy(due = midnight.minusMillis(1)), task, last, task.copy(due = end)), "unused")
        }
        assertEquals(listOf(task, last), result.items)
        assertNull(result.cursor)
    }

    @Test fun calendarSkipsEarlierPagesAndKeepsContinuation() {
        val visited = mutableListOf<String?>()
        val result = taskWindow(day, null) {
            visited.add(it)
            if (it == null) TaskPage(listOf(task.copy(due = midnight.minusSeconds(1))), "second")
            else TaskPage(listOf(task), "third")
        }
        assertEquals(listOf(null, "second"), visited)
        assertEquals(TaskPage(listOf(task), "third"), result)
    }

    @Test fun stopsWhenTheDayIsEmpty() {
        val result = taskWindow(day, null) { TaskPage(listOf(task.copy(due = midnight.plusSeconds(86400))), "later") }
        assertEquals(TaskPage(), result)
    }

    @Test fun paginationDeduplicatesOverlappingRows() {
        val next = task.copy(id = "next")
        assertEquals(TaskPage(listOf(task, next)), TaskPage(listOf(task), "cursor").append(TaskPage(listOf(task, next))))
    }

    @Test fun patchIncludesOnlyChangedFieldsAndCanClearANote() {
        assertTrue(task.changes(draft).isEmpty())
        assertEquals(mapOf("title" to "Visit", "note" to null), task.changes(draft.copy(title = " Visit ", note = " ")))
        val due = midnight.plusSeconds(7200)
        assertEquals(mapOf("dueAt" to due.toString()), task.changes(draft.copy(due = due)))
    }

    @Test fun editsMayKeepAnOverdueTimeButCannotMoveToAnotherPastTime() {
        val now = midnight.plusSeconds(120)
        assertNull(draft.validate(now, task.due))
        assertNotNull(draft.validate(now))
        assertNotNull(draft.copy(due = now.minusSeconds(1)).validate(now, task.due))
    }

    @Test fun rejectsClosedTasksAndCrossLeadEdits() {
        for (status in listOf("completed", "cancelled")) {
            assertThrows(IllegalArgumentException::class.java) { task.copy(status = status).changes(draft) }
        }
        assertThrows(IllegalArgumentException::class.java) { task.changes(draft.copy(leadId = "other")) }
    }

    @Test fun repeatedCalendarCursorCannotLoopForever() {
        assertThrows(IllegalStateException::class.java) { taskWindow(day, "same") { TaskPage(emptyList(), "same") } }
    }
}
