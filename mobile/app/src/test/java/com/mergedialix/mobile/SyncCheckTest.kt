package com.mergedialix.mobile

import java.time.Instant
import org.junit.Assert.*
import org.junit.Test

class SyncCheckTest {
    private val phone = "+919800000001"
    private val row = LogEntry(7, 100, phone, "outgoing", 14)
    private val call = BusinessCall("device-7-100", 100, phone, "outgoing", 14)
    private val record = CallRecord("id", "lead", phone, "outgoing", Instant.ofEpochMilli(100),
        14, "", "", call.deviceId)
    private var uploads = 0

    private fun inspect(expected: BusinessCall? = null, rows: List<LogEntry> = listOf(row),
                        excluded: Set<String> = emptySet(), records: List<CallRecord> = emptyList(),
                        allowed: () -> Boolean = { true }, status: String = "created") =
        checkLatestCall(rows, phone, 100, "device", excluded, expected, { records }, allowed) {
            uploads++
            assertEquals(call, it)
            listOf(Receipt(0, it.deviceId, status))
        }

    @Test fun checkIsReadOnlyAndHidesNumbers() {
        val result = inspect(rows = listOf(row.copy(phone = "+919800000002"), row))
        assertEquals(call, result.retry)
        assertFalse(result.message.contains(phone))
        assertEquals(0, uploads)
    }

    @Test fun neverRecoverUnapprovedOrInvalidRecords() {
        for (bad in listOf(row.copy(date = 99), row.copy(phone = null), row.copy(direction = null),
                row.copy(phone = "+919800000002"), row.copy(duration = -1))) {
            assertNull(inspect(call, listOf(bad)).retry)
        }
        assertTrue(inspect(call, excluded = setOf(phone)).message.startsWith("Excluded"))
        assertEquals(0, uploads)
    }

    @Test fun blocksAChangedCallOrRevokedPermission() {
        inspect(call, listOf(row.copy(id = 9)))
        var checks = 0
        inspect(call, allowed = { ++checks == 1 })
        assertEquals(2, checks)
        assertEquals(0, uploads)
    }

    @Test fun confirmedAndSimilarCallsAreNotReplayed() {
        assertTrue(inspect(call, records = listOf(record)).message.startsWith("Confirmed"))
        assertNull(inspect(call, records = listOf(record.copy(deviceCallId = "other"))).retry)
        assertEquals(0, uploads)
    }

    @Test fun distinguishesReceiptsOnExplicitRetry() {
        assertTrue(inspect(call).message.startsWith("Saved"))
        assertTrue(inspect(call, status = "duplicate").message.startsWith("Already"))
        assertTrue(inspect(call, status = "excluded").message.startsWith("Excluded"))
        assertTrue(inspect(call, status = "invalid").message.startsWith("Upload unconfirmed"))
        assertEquals(4, uploads)
    }
}
