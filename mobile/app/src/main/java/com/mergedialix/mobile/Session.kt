package com.mergedialix.mobile

import java.io.IOException

interface RefreshStore {
    fun read(): String?
    fun write(token: String)
    fun clear()
}

class Tokens(val access: String, val refresh: String)
class ApiFailure(val status: Int, val code: String, message: String) : IOException(message)
class SignedOut : IOException("Please sign in again.")

interface AuthApi {
    fun login(email: String, password: String): Tokens
    fun requestOtp(phone: String)
    fun verifyOtp(phone: String, otp: String): Tokens
    fun refresh(token: String): Tokens
    fun logout(token: String)
}

// All calls are serialized, including refresh rotation across activity recreation.
class Session(private val api: AuthApi, private val store: RefreshStore,
              private val onSignedOut: () -> Unit = {}) {
    private var access: String? = null

    private fun accept(tokens: Tokens): String {
        store.write(tokens.refresh)
        access = tokens.access
        return tokens.access
    }

    @Synchronized fun login(email: String, password: String) {
        accept(api.login(email.trim(), password))
    }

    @Synchronized fun requestOtp(phone: String) = api.requestOtp(phone.trim())

    @Synchronized fun verifyOtp(phone: String, otp: String) {
        require(Regex("[0-9]{6}").matches(otp)) { "Enter the six-digit code." }
        accept(api.verifyOtp(phone.trim(), otp))
    }

    private fun expire(): Nothing {
        access = null
        try { store.clear() } finally { onSignedOut() }
        throw SignedOut()
    }

    private fun renew(): String {
        val token = store.read() ?: expire()
        return try {
            accept(api.refresh(token))
        } catch (e: ApiFailure) {
            if (e.status in listOf(400, 401, 403)) expire()
            throw e
        }
    }

    @Synchronized fun <T> authorized(request: (String) -> T): T {
        val current = access ?: renew()
        try {
            return request(current)
        } catch (e: ApiFailure) {
            if (e.code == "ACCOUNT_DEACTIVATED") expire()
            if (e.status != 401) throw e
        }
        val rotated = renew()
        return try {
            request(rotated)
        } catch (e: ApiFailure) {
            if (e.status == 401 || e.code == "ACCOUNT_DEACTIVATED") expire()
            throw e
        }
    }

    @Synchronized fun logout() {
        access = null
        val previous = try { store.read() } finally {
            try { store.clear() } finally { onSignedOut() }
        }
        if (previous != null) api.logout(previous)
    }
}
