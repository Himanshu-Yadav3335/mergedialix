package com.mergedialix.mobile

internal class LeadDraft(name: String, phone: String, email: String, source: String,
                         private val statusId: String?) {
    private val name = name.trim()
    private val phone = phone.trim()
    private val email = email.trim()
    private val source = source.trim()

    // The API performs country-specific validation and normalizes the number to E.164.
    fun error(): String? = when {
        name.isEmpty() || name.length > 120 -> "Enter a name of up to 120 characters."
        phone.length > 25 || !phone.matches(Regex("[+]?[0-9 ()-]+")) ||
            phone.count { it in '0'..'9' } !in 7..15 -> "Enter a valid primary phone number."
        email.length > 254 || (email.isNotEmpty() &&
            !email.matches(Regex("[^\\s@]+@[^\\s@]+[.][^\\s@]+"))) -> "Check the email address."
        source.length > 100 -> "Source must be 100 characters or fewer."
        else -> null
    }

    fun fields(): Map<String, String> = buildMap {
        require(error() == null)
        put("name", name)
        put("phone", phone)
        if (email.isNotEmpty()) put("email", email)
        if (source.isNotEmpty()) put("source", source)
        if (statusId != null) put("statusId", statusId)
    }
}

internal fun leadSaveError(code: String): String? = when (code) {
    "PHONE_TAKEN" -> "A lead with this phone number already exists. Check Leads or ask your manager."
    "VALIDATION_ERROR" -> "Check the phone number, country code and email address."
    else -> null
}
