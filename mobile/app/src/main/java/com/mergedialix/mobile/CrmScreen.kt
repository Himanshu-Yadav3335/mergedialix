package com.mergedialix.mobile

import android.content.Intent
import android.widget.Toast
import java.io.IOException

abstract class CrmScreen : Screen() {
    protected val crm get() = application as CrmApplication
    protected var busy = false
        private set

    protected fun notifyUser(message: String) = Toast.makeText(this, message, Toast.LENGTH_LONG).show()

    protected fun <T> request(work: (String) -> T, failure: (String) -> Unit = ::notifyUser,
                            done: (T) -> Unit) {
        if (busy) return
        busy = true
        loading(true)
        crm.worker.execute {
            val result = runCatching { crm.session.authorized(work) }
            runOnUiThread {
                if (isFinishing || isDestroyed) return@runOnUiThread
                busy = false
                loading(false)
                result.fold(done) { error ->
                    when (error) {
                        is SignedOut -> {
                            startActivity(Intent(this, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP))
                            finish()
                        }
                        is ApiFailure -> failure(error.message ?: "Request failed.")
                        is IOException -> failure("Check your connection and try again.")
                        else -> failure("Could not complete the request.")
                    }
                }
            }
        }
    }
}
