package com.mergedialix.mobile

import org.junit.Assert.*
import org.junit.Test
import java.time.Instant
import java.time.OffsetDateTime

class CallHistoryTest {
    private val now = Instant.parse("2026-12-18T08:30:00Z")
    private val call = CallRecord("one", "lead", "fixture", "incoming", now, 73, "busy", "Try later")
    private val task = FollowUp("lead", " Call back ", now.plusSeconds(60), " ")

    @Test fun scopesDirectionAndCursorToTheLead() {
        val filter = CallFilter("lead", "missed")
        assertEquals(mapOf("leadId" to "lead", "direction" to "missed", "cursor" to "next",
            "limit" to "25"), filter.params("next"))
        assertEquals(mapOf("limit" to "25"), CallFilter(null).params(null))
    }

    @Test fun paginationRemovesOverlapAndPreservesEdits() {
        val first = CallPage(listOf(call), "next")
        val edited = call.copy(note = "Changed")
        val second = call.copy(id = "two")
        val result = first.updated(edited).append(CallPage(listOf(call, second)))
        assertEquals(listOf(edited, second), result.items)
        assertNull(result.cursor)
    }

    @Test fun patchOnlySendsChangedFields() {
        assertTrue(call.changes("busy", " Try later ").isEmpty())
        assertEquals(mapOf("note" to "Next week"), call.changes("busy", " Next week "))
        assertEquals(mapOf("disposition" to "callback"), call.changes("callback", call.note))
    }

    @Test fun clearingSendsExplicitNulls() {
        assertEquals(mapOf("disposition" to null, "note" to null), call.changes("", "  "))
    }

    @Test fun rejectsInvalidDispositionOrOversizedNote() {
        assertThrows(IllegalArgumentException::class.java) { call.changes("other", "") }
        assertThrows(IllegalArgumentException::class.java) { call.changes("busy", "x".repeat(2001)) }
    }

    @Test fun taskRequiresLeadTitleAndFutureDate() {
        assertNull(task.validate(now))
        assertNotNull(task.copy(leadId = "").validate(now))
        assertNotNull(task.copy(title = "  ").validate(now))
        assertNotNull(task.copy(title = "x".repeat(201)).validate(now))
        assertNotNull(task.copy(note = "x".repeat(2001)).validate(now))
        assertNotNull(task.copy(due = now).validate(now))
    }

    @Test fun convertsLocalTimeAndOmitsBlankNote() {
        val due = OffsetDateTime.parse("2026-12-18T14:01:00+05:30").toInstant()
        assertEquals(mapOf("leadId" to "lead", "title" to "Call back",
            "dueAt" to "2026-12-18T08:31:00Z"), task.copy(due = due).fields())
        assertEquals("Details", task.copy(note = " Details ").fields()["note"])
    }

    @Test fun formatsMissedAndConnectedDurations() {
        assertEquals("0s", call.copy(seconds = 0).duration())
        assertEquals("1m 13s", call.duration())
    }
}
