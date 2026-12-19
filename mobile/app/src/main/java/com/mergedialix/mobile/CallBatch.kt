package com.mergedialix.mobile

import java.security.MessageDigest

internal data class LogEntry(val id: Long, val date: Long, val phone: String?,
                             val direction: String?, val duration: Long)
internal data class BusinessCall(val deviceId: String, val date: Long, val phone: String,
                                 val direction: String, val duration: Long)
internal data class Receipt(val index: Int, val id: String, val status: String)

internal enum class SyncAction { CLEAR, PAUSE, RETRY, CONTINUE }

internal fun syncAction(owner: String?, account: String?, permitted: Boolean,
                        failure: Throwable? = null): SyncAction = when {
    !permitted || owner.isNullOrBlank() -> SyncAction.CLEAR
    account != null && owner != account -> SyncAction.CLEAR
    failure is SignedOut -> SyncAction.PAUSE
    failure != null -> SyncAction.RETRY
    account == null -> SyncAction.PAUSE
    else -> SyncAction.CONTINUE
}

internal fun numberKey(phone: String): String =
    MessageDigest.getInstance("SHA-256").digest(phone.toByteArray())
        .joinToString("") { "%02x".format(it) }

internal fun selectCalls(rows: List<LogEntry>, device: String, approved: Map<String, Long>,
                         excluded: Set<String>): List<BusinessCall> {
    require(rows.size <= 100)
    return rows.mapNotNull { row ->
        val phone = row.phone ?: return@mapNotNull null
        val since = approved[numberKey(phone)] ?: return@mapNotNull null
        if (row.date < since || phone in excluded || row.duration !in 0L..86400L ||
            row.direction !in setOf("incoming", "outgoing", "missed")) return@mapNotNull null
        BusinessCall("$device-${row.id}-${row.date}", row.date, phone,
            requireNotNull(row.direction), row.duration)
    }
}

// Replay the page on incomplete acknowledgements. The API deduplicates by deviceCallId.
internal fun acknowledged(batch: List<BusinessCall>, receipts: List<Receipt>): Boolean =
    receipts.size == batch.size && receipts.map { it.index }.toSet().size == batch.size &&
        receipts.all { batch.getOrNull(it.index)?.deviceId == it.id &&
            it.status in setOf("created", "duplicate", "excluded") }
