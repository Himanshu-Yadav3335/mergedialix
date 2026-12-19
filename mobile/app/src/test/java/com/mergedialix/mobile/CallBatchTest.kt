package com.mergedialix.mobile

import org.junit.Assert.*
import org.junit.Test

class CallBatchTest {
    private val phone = "+919800000001"
    private val approved = mapOf(numberKey(phone) to 100L)
    private val example = LogEntry(1, 100, phone, "incoming", 12)
    private fun batch(vararg rows: LogEntry) = selectCalls(rows.toList(), "device", approved, emptySet())

    @Test fun excludesUnapprovedPrivateAndHistoricalCalls() {
        assertTrue(batch(example.copy(date = 99), example.copy(phone = null),
            example.copy(phone = "+919800000002")).isEmpty())
        assertTrue(selectCalls(listOf(example), "device", approved, setOf(phone)).isEmpty())
    }

    @Test fun ignoresUnsupportedTypesAndInvalidDurations() {
        assertTrue(batch(example.copy(direction = null), example.copy(direction = "rejected"),
            example.copy(duration = -1), example.copy(duration = 86401)).isEmpty())
    }

    @Test fun handlesSameTimestampAndStableRetries() {
        val rows = arrayOf(example, example.copy(id = 2, direction = "outgoing"),
            example.copy(id = 3, direction = "missed", duration = 0))
        val calls = batch(*rows)
        assertEquals(listOf("incoming", "outgoing", "missed"), calls.map { it.direction })
        assertEquals(3, calls.map { it.deviceId }.distinct().size)
        assertEquals(calls, batch(*rows))
        assertNotEquals(calls, selectCalls(rows.toList(), "another", approved, emptySet()))
    }

    @Test fun requiresOneMatchingReceiptPerCall() {
        val calls = batch(example, example.copy(id = 2))
        val a = Receipt(0, calls[0].deviceId, "created")
        val b = Receipt(1, calls[1].deviceId, "duplicate")
        assertTrue(acknowledged(calls, listOf(b, a)))
        assertTrue(acknowledged(calls, listOf(a.copy(status = "excluded"), b)))
        assertFalse(acknowledged(calls, listOf(a)))
        assertFalse(acknowledged(calls, listOf(a, a)))
        assertFalse(acknowledged(calls, listOf(a, b.copy(id = "wrong"))))
        assertFalse(acknowledged(calls, listOf(a, b.copy(status = "invalid"))))
    }

    @Test(expected = IllegalArgumentException::class)
    fun enforcesApiBatchLimit() {
        selectCalls(List(101) { example }, "device", approved, emptySet())
    }
}
