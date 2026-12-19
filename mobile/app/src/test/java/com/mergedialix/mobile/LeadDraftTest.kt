package com.mergedialix.mobile

import org.junit.Assert.*
import org.junit.Test

class LeadDraftTest {
    private val phone = "+16505550110"

    @Test fun omitsBlankFieldsAndLeavesOwnershipToServer() {
        assertEquals(mapOf("name" to "Asha", "phone" to phone),
            LeadDraft(" Asha ", " $phone ", " ", "", null).fields())
    }

    @Test fun sendsSelectedStatusAndTrimmedOptionalFields() {
        val id = "0123456789abcdef01234567"
        assertEquals(mapOf("name" to "Sam", "phone" to phone, "statusId" to id,
            "email" to "sam@example.test", "source" to "Website"),
            LeadDraft("Sam", phone, " sam@example.test ", " Website ", id).fields())
    }

    @Test fun rejectsMissingNamesAndMalformedNumbers() {
        assertNotNull(LeadDraft(" ", phone, "", "", null).error())
        for (number in listOf("", "+", "123456", "00+12345678", "1234567890123456", "555abcd1234")) {
            val draft = LeadDraft("Sam", number, "", "", null)
            assertNotNull(draft.error())
            assertThrows(IllegalArgumentException::class.java) { draft.fields() }
        }
    }

    @Test fun acceptsFormattedNumbersAndChecksEmailAndLengths() {
        assertNull(LeadDraft("Sam", "+1 (650) 555-0110", "", "", null).error())
        assertNull(LeadDraft("Sam", "9876543210", "", "", null).error())
        assertNotNull(LeadDraft("Sam", phone, "bad@", "", null).error())
        assertNotNull(LeadDraft("Sam", phone, "", "a".repeat(101), null).error())
        assertNotNull(LeadDraft("a".repeat(121), phone, "", "", null).error())
    }

    @Test fun duplicatePhoneIsActionableAndAuthErrorsPassThrough() {
        assertTrue(leadSaveError("PHONE_TAKEN")!!.contains("already exists"))
        assertNotNull(leadSaveError("VALIDATION_ERROR"))
        assertNull(leadSaveError("TOKEN_EXPIRED"))
    }
}
