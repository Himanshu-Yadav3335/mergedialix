package com.mergedialix.mobile

import org.junit.Assert.*
import org.junit.Test
import java.io.IOException

class SessionTest {
    private class Store : RefreshStore {
        var saved: String? = null
        override fun read() = saved
        override fun write(token: String) { saved = token }
        override fun clear() { saved = null }
    }

    private val store = Store()
    private var rotations = 0
    private var rejected = false
    private var offline = false
    private var requested = false
    private var revoked = false
    private val api = object : AuthApi {
        override fun login(email: String, password: String): Tokens {
            if (rejected) throw ApiFailure(401, "INVALID_CREDENTIALS", "Invalid")
            return Tokens("initial", "first", "company/rep")
        }
        override fun requestOtp(phone: String) { requested = true }
        override fun verifyOtp(phone: String, otp: String): Tokens {
            check(requested)
            return Tokens("verified", "first")
        }
        override fun refresh(token: String): Tokens {
            rotations++
            if (offline) throw IOException()
            if (rejected) throw ApiFailure(401, "INVALID_REFRESH_TOKEN", "Expired")
            check(token == "first")
            return Tokens("renewed", "second", "company/rep")
        }
        override fun logout(token: String) {
            if (offline) throw IOException()
            revoked = true
        }
    }
    private val session = Session(api, store)
    private fun signIn() = session.login("test@example.com", "fixture")

    @Test fun expiryClearsRemindersAndPausesOnlyTheOriginalAccountsSync() {
        var cleanups = 0
        val active = Session(api, store) { cleanups++ }
        active.login("test@example.com", "fixture")
        val owner = requireNotNull(active.account)
        val expired = assertThrows(SignedOut::class.java) {
            active.authorized<Unit> { throw ApiFailure(403, "ACCOUNT_DEACTIVATED", "Disabled") }
        }
        assertEquals(1, cleanups)
        assertNull(active.account)
        assertEquals(SyncAction.PAUSE, syncAction(owner, active.account, true, expired))

        active.login("test@example.com", "fixture")
        assertEquals(SyncAction.CONTINUE, syncAction(owner, active.account, true))
        assertEquals(SyncAction.CLEAR, syncAction("other/rep", active.account, true))
        assertEquals(SyncAction.CLEAR, syncAction(owner, active.account, false))
        active.logout()
        assertEquals(2, cleanups)
    }

    @Test fun offlineLogoutClearsScheduledReminders() {
        var cleared = false
        val active = Session(api, store) { cleared = true }
        active.login("test@example.com", "fixture")
        offline = true
        assertThrows(IOException::class.java) { active.logout() }
        assertTrue(cleared)
    }

    @Test fun invalidRefreshClearsRemindersButNetworkLossDoesNot() {
        signIn()
        var cleared = false
        val restored = Session(api, store) { cleared = true }
        offline = true
        assertThrows(IOException::class.java) { restored.authorized { it } }
        assertFalse(cleared)
        offline = false
        rejected = true
        assertThrows(SignedOut::class.java) { restored.authorized { it } }
        assertTrue(cleared)
    }

    @Test fun offlineRestartRecoversOnSameAccountWithoutSigningInAgain() {
        signIn()
        val restarted = Session(api, store)
        offline = true
        repeat(3) {
            val failure = assertThrows(IOException::class.java) { restarted.authorized { it } }
            assertEquals(SyncAction.RETRY, syncAction("company/rep", restarted.account, true, failure))
            assertEquals("first", store.saved)
        }
        offline = false
        assertEquals("renewed", restarted.authorized { it })
        assertEquals(SyncAction.CONTINUE, syncAction("company/rep", restarted.account, true))
        assertEquals("second", store.saved)
    }

    @Test fun invalidSessionPausesUntilSameAccountReturns() {
        signIn()
        val owner = requireNotNull(session.account)
        rejected = true
        val failure = assertThrows(SignedOut::class.java) {
            session.authorized<Unit> { throw ApiFailure(401, "TOKEN_EXPIRED", "Expired") }
        }
        assertNull(session.account)
        assertEquals(SyncAction.PAUSE, syncAction(owner, session.account, true, failure))
        rejected = false
        signIn()
        assertEquals(SyncAction.CONTINUE, syncAction(owner, session.account, true))
        session.logout()
        assertNull(session.account)
    }

    @Test fun neverRestoresForDifferentUserCompanyOrRevokedPermission() {
        assertEquals(SyncAction.CLEAR, syncAction("a/rep", "a/other", true))
        assertEquals(SyncAction.CLEAR, syncAction("a/rep", "b/rep", true))
        assertEquals(SyncAction.CLEAR, syncAction("a/rep", "a/rep", false, IOException()))
        assertEquals(SyncAction.CLEAR, syncAction(null, "a/rep", true))
    }

    @Test fun temporaryRefreshFailureKeepsCheckpointEligibleForRetry() {
        signIn()
        val gateway = object : AuthApi by api {
            override fun refresh(token: String): Tokens = throw ApiFailure(503, "UNAVAILABLE", "Offline")
        }
        val restarted = Session(gateway, store)
        val failure = assertThrows(ApiFailure::class.java) { restarted.authorized { it } }
        assertEquals(SyncAction.RETRY, syncAction("company/rep", restarted.account, true, failure))
        assertEquals("first", store.saved)
    }

    @Test fun invalidCredentialsLeaveNoSession() {
        rejected = true
        assertThrows(ApiFailure::class.java) { signIn() }
        assertNull(store.saved)
    }

    @Test fun otpRequiresSixDigitsAndPersistsOnlyRefresh() {
        session.requestOtp("fixture")
        assertThrows(IllegalArgumentException::class.java) { session.verifyOtp("fixture", "short") }
        session.verifyOtp("fixture", "123456")
        assertEquals("verified", session.authorized { it })
        assertEquals("first", store.saved)
    }

    @Test fun restartUsesRotatedToken() {
        signIn()
        assertEquals("renewed", Session(api, store).authorized { it })
        assertEquals("second", store.saved)
    }

    @Test fun refreshesAndRetriesOnce() {
        signIn()
        val result = session.authorized {
            if (it == "initial") throw ApiFailure(401, "TOKEN_EXPIRED", "Expired")
            it
        }
        assertEquals("renewed", result)
        assertEquals(1, rotations)
        assertEquals("second", store.saved)
    }

    @Test fun secondUnauthorizedResponseStopsRetries() {
        signIn()
        assertThrows(SignedOut::class.java) {
            session.authorized<Unit> { throw ApiFailure(401, "INVALID_TOKEN", "Invalid") }
        }
        assertEquals(1, rotations)
        assertNull(store.saved)
    }

    @Test fun offlineRestorePreservesSessionButInvalidRefreshClearsIt() {
        signIn()
        offline = true
        val restored = Session(api, store)
        assertThrows(IOException::class.java) { restored.authorized { it } }
        assertEquals("first", store.saved)
        offline = false
        rejected = true
        assertThrows(SignedOut::class.java) { restored.authorized { it } }
        assertNull(store.saved)
    }

    @Test fun deactivationClearsSessionImmediately() {
        signIn()
        assertThrows(SignedOut::class.java) {
            session.authorized<Unit> { throw ApiFailure(403, "ACCOUNT_DEACTIVATED", "Disabled") }
        }
        assertNull(store.saved)
        assertEquals(0, rotations)
    }

    @Test fun logoutRevokesAndClears() {
        signIn()
        session.logout()
        assertTrue(revoked)
        assertNull(store.saved)
        assertThrows(SignedOut::class.java) { session.authorized { it } }
    }

    @Test fun logoutClearsLocalSessionEvenWhenOffline() {
        signIn()
        offline = true
        assertThrows(IOException::class.java) { session.logout() }
        assertNull(store.saved)
    }
}
