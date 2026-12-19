package com.mergedialix.mobile

import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter

internal class SyncCheck(val message: String, val retry: BusinessCall? = null)

internal fun checkLatestCall(
    rows: List<LogEntry>, phone: String, since: Long, device: String, excluded: Set<String>,
    expected: BusinessCall?, history: () -> List<CallRecord>, allowed: () -> Boolean,
    upload: (BusinessCall) -> List<Receipt>
): SyncCheck {
    if (!allowed()) return SyncCheck("Sync unavailable. Check the account, consent and permission.")
    if (phone in excluded) return SyncCheck("Excluded by your account. No upload allowed.")
    val row = rows.firstOrNull { it.date >= since && it.phone == phone }
        ?: return SyncCheck("No primary number match in the latest 100 phone records since approval. Check the number, SIM dialler and approval time.")
    val call = selectCalls(listOf(row), device, mapOf(numberKey(phone) to since), excluded).singleOrNull()
        ?: return SyncCheck("Matched the number, but Android reported an unsupported type or duration.")
    if (expected != null && expected != call) return SyncCheck("Call changed. Check again before retrying.")
    val time = DateTimeFormatter.ofPattern("d MMM HH:mm").withZone(ZoneId.systemDefault())
        .format(Instant.ofEpochMilli(call.date))
    val summary = "\n\n$time · ${call.direction} · ${call.duration}s"
    val records = history()
    if (!allowed()) return SyncCheck("Sync changed. Check again.")
    if (records.any { it.deviceCallId == call.deviceId }) {
        return SyncCheck("Confirmed in this lead’s CRM history.$summary")
    }
    if (records.any { it.startedAt.toEpochMilli() == call.date && it.direction == call.direction &&
            it.phone == phone }) {
        return SyncCheck("A similar call already exists. Retry blocked to avoid a duplicate.$summary")
    }
    if (expected == null) return SyncCheck(
        "Matched on this phone. Missing from the latest 25 calls for this lead. Retry sends only this call.$summary", call)
    val receipts = upload(call)
    if (!acknowledged(listOf(call), receipts)) return SyncCheck("Upload unconfirmed. Check again.$summary")
    if (receipts.single().status == "excluded") return SyncCheck("Excluded by the server. No call saved.")
    val result = if (receipts.single().status == "created") "Saved" else "Already on server"
    return SyncCheck("$result. Check sync status again to verify the lead link.$summary")
}
