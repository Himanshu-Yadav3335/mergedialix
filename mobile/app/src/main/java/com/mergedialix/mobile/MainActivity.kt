package com.mergedialix.mobile

import android.app.AlertDialog
import android.app.Application
import android.content.ActivityNotFoundException
import android.content.Intent
import android.net.Uri
import android.os.Bundle
import android.text.InputFilter
import android.text.InputType
import android.view.Gravity
import android.view.inputmethod.EditorInfo
import android.widget.LinearLayout
import android.widget.Toast
import java.io.IOException
import java.util.concurrent.Executors

class CrmApplication : Application() {
    internal val reminders by lazy { ReminderStore(this) }
    val api by lazy { CrmApi(reminders) }
    val session by lazy { Session(api, TokenVault(this)) { reminders.signOut() } }
    internal val callSync by lazy { CallSync(this) }
    val worker = Executors.newSingleThreadExecutor()
}

class MainActivity : Screen() {
    private val crm get() = application as CrmApplication
    private var busy = false
    private var back: (() -> Unit)? = null
    private var statuses = emptyMap<String, String>()
    private var search = ""
    private var page = LeadPage(emptyList(), null)
    private var listPosition = 0
    private var pendingLead: Lead? = null

    override fun onCreate(state: Bundle?) {
        super.onCreate(state)
        if (android.os.Build.VERSION.SDK_INT >= 33) {
            onBackInvokedDispatcher.registerOnBackInvokedCallback(
                android.window.OnBackInvokedDispatcher.PRIORITY_DEFAULT
            ) { navigateBack() }
        }
        header()
        load("", initial = true)
    }

    @Deprecated("Back handling for Android 10–12")
    override fun onBackPressed() = navigateBack()

    private fun navigateBack() {
        if (back == null) finish() else if (!busy) back?.invoke()
    }

    private fun message(error: Throwable) = when (error) {
        is ApiFailure -> error.message ?: "Request failed."
        is IOException -> "Cannot reach the server. Check your connection and try again."
        else -> "Could not complete this action. Please try again."
    }

    private fun toast(text: String) = Toast.makeText(this, text, Toast.LENGTH_LONG).show()

    private fun <T> run(
        work: () -> T,
        failure: (String) -> Unit = ::toast,
        success: (T) -> Unit
    ) {
        if (busy) return
        busy = true
        loading(true)
        crm.worker.execute {
            val result = runCatching(work)
            runOnUiThread {
                if (isDestroyed || isFinishing) return@runOnUiThread
                busy = false
                loading(false)
                result.fold(success) { error ->
                    if (error is SignedOut) signIn() else failure(message(error))
                }
            }
        }
    }

    private fun signIn(phoneMode: Boolean = false, sentTo: String? = null) {
        if (crm.callSync.enabled) crm.callSync.pause()
        pendingLead = null
        statuses = emptyMap()
        page = LeadPage(emptyList(), null)
        search = ""
        back = if (phoneMode) ({ signIn() }) else null
        header()
        content.label(if (sentTo == null) "Welcome back" else "Verify your number", 29, ink, true, 46)
        if (crm.callSync.enabled) {
            content.label("Call sync paused. Sign in with the same account to resume pending calls.", 14, muted, gap = 12)
            content.action("Forget pending sync and selections", gap = 8) {
                crm.callSync.disable()
                signIn(phoneMode, sentTo)
            }
        }
        content.label(if (sentTo == null) "Sign in to your sales workspace." else
            "Enter the six-digit code for your registered phone.", 15, muted, gap = 8)
        val form = content.card(24)
        val code = sentTo != null
        form.label(if (code) "Verification code" else if (phoneMode) "Mobile number" else "Email address", bold = true)
        val first = when {
            code -> form.input("6-digit code", InputType.TYPE_CLASS_NUMBER)
            phoneMode -> form.input("Include country code", InputType.TYPE_CLASS_PHONE)
            else -> form.input("you@company.com", InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_EMAIL_ADDRESS)
        }
        first.filters = arrayOf(InputFilter.LengthFilter(if (code) 6 else if (phoneMode) 25 else 254))
        val password = if (phoneMode) null else {
            form.label("Password", bold = true, gap = 17)
            form.input("Enter your password", InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_PASSWORD)
                .apply { filters = arrayOf(InputFilter.LengthFilter(128)) }
        }
        val submit = form.action(when {
            code -> "Verify and sign in"
            phoneMode -> "Request code"
            else -> "Sign in"
        }, primary = true, gap = 22) {
            val value = first.text.toString().trim()
            val secret = password?.text?.toString().orEmpty()
            when {
                value.isBlank() -> first.error = "Required"
                code && !Regex("[0-9]{6}").matches(value) -> first.error = "Enter six digits"
                !phoneMode && secret.isEmpty() -> password?.error = "Enter your password"
                sentTo != null -> run({ crm.session.verifyOtp(sentTo, value) }) { load("", initial = true) }
                phoneMode -> run({ crm.session.requestOtp(value) }) { signIn(true, value) }
                else -> run({ crm.session.login(value, secret) }) { load("", initial = true) }
            }
        }
        (password ?: first).apply {
            imeOptions = EditorInfo.IME_ACTION_DONE
            setOnEditorActionListener { _, _, _ -> submit.performClick() }
        }
        if (code) form.action("Change number or resend", gap = 8) { signIn(true) }
        content.action(if (phoneMode) "Use email and password" else "Sign in with a phone code", gap = 14) {
            signIn(!phoneMode)
        }
        if (BuildConfig.API_URL.startsWith("http:")) {
            content.label("Local preview · Sample accounts only", 12, muted, gap = 20).gravity = Gravity.CENTER
        }
    }

    private fun logout() {
        crm.callSync.disable()
        run({ crm.session.logout() }, {
            signIn()
            toast("Signed out locally. Server sign-out could not be confirmed.")
        }) { signIn() }
    }

    private fun load(term: String, after: String? = null, initial: Boolean = false) {
        val offset = if (after == null) 0 else scroll.scrollY
        run({
            crm.session.authorized { token ->
                val data = crm.api.leads(token, term, after)
                val names = if (after == null) crm.api.statuses(token) else statuses
                data to names
            }
        }, { error ->
            if (!initial) toast(error) else {
                header()
                content.label("Unable to load leads", 24, ink, true, 36)
                content.label(error, 15, muted, gap = 10)
                content.action("Retry", true, 18) { load("", initial = true) }
                content.action("Sign out", gap = 12) { logout() }
            }
        }) { (data, names) ->
            if (initial && crm.reminders.enabled) crm.worker.execute {
                runCatching { crm.reminders.refresh(crm) }
            }
            if (initial) crm.callSync.restore(crm.session.account)
            statuses = names
            search = term
            page = if (after == null) data else LeadPage((page.items + data.items).distinctBy { it.id }, data.cursor)
            listPosition = offset
            showList()
        }
    }

    private fun showList() {
        back = null
        header().action("Sign out") {
            AlertDialog.Builder(this).setTitle("Sign out of Mergedialix?")
                .setNegativeButton("Cancel", null).setPositiveButton("Sign out") { _, _ -> logout() }.show()
        }
        content.row(20).apply {
            label("Leads", 29, ink, true, weight = 1f)
            action("+ New Lead", true) {
                listPosition = scroll.scrollY
                newLead()
            }
        }
        content.action("Call history", gap = 12) {
            startActivity(Intent(this, CallsActivity::class.java))
        }
        content.action("Tasks & follow-ups", gap = 12) {
            startActivity(Intent(this, TasksActivity::class.java))
        }
        content.action("Follow-up reminders", gap = 10) {
            startActivity(Intent(this, RemindersActivity::class.java))
        }
        if (crm.callSync.enabled) {
            content.action("Stop all call sync", gap = 8) {
                crm.callSync.disable()
                showList()
            }
        } else {
            content.label("Enable call sync from a lead’s primary phone.", 13, muted, gap = 8)
        }
        val controls = content.row(14)
        val field = controls.input("Name or full phone", InputType.TYPE_CLASS_TEXT, gap = 0, weight = 1f)
        field.filters = arrayOf(InputFilter.LengthFilter(120))
        field.setText(search)
        field.imeOptions = EditorInfo.IME_ACTION_SEARCH
        field.setOnEditorActionListener { _, _, _ -> load(field.text.toString().trim()); true }
        controls.action("Search", true, 8) { load(field.text.toString().trim()) }
        val info = content.row(12)
        info.label(if (page.cursor == null) "${page.items.size} results" else "${page.items.size} loaded",
            13, muted, weight = 1f)
        if (search.isNotEmpty()) info.action("Clear") { load("") }
        else info.action("Refresh") { load("") }
        if (page.items.isEmpty()) {
            val card = content.card()
            card.label(when {
                page.cursor != null -> "No matches so far"
                search.isEmpty() -> "No leads yet"
                else -> "No matches"
            }, 18, ink, true)
            card.label(when {
                page.cursor != null -> "Load more to search the next page."
                search.isEmpty() -> "Leads assigned to you will appear here."
                else -> "Try a different name or a full phone number."
            }, 14, muted, gap = 6)
        }
        page.items.forEach { item ->
            val card = content.card()
            val title = card.row()
            title.label(item.name, 18, ink, true, weight = 1f)
            title.label("›", 24, blue, gap = 10)
            card.label(item.phone, 15, muted, gap = 3)
            val footer = card.row(12)
            footer.label(statuses[item.statusId] ?: "Unknown", 12, blue, true).apply {
                background = panel(tint, radius = 16)
                setPadding(dp(11), dp(6), dp(11), dp(6))
            }
            if (item.source.isNotBlank()) footer.label(item.source, 13, muted, gap = 10, weight = 1f)
            card.isFocusable = true
            card.setOnClickListener {
                listPosition = scroll.scrollY
                run({ crm.session.authorized { crm.api.detail(it, item.id) } }) { detail(it) }
            }
        }
        page.cursor?.let { cursor ->
            content.action("Load more", gap = 16) { load(search, cursor) }
        }
        scroll.post { scroll.scrollTo(0, listPosition) }
    }

    private fun newLead() {
        back = ::showList
        header().action("Cancel") { showList() }
        content.label("New lead", 26, ink, true, 20)
        content.label("This lead will be assigned to you.", 14, muted, gap = 4)
        val form = content.card()
        fun field(title: String, hint: String, type: Int, limit: Int): android.widget.EditText {
            form.label(title, bold = true, gap = 12)
            return form.input(hint, type).apply {
                filters = arrayOf(InputFilter.LengthFilter(limit))
            }
        }
        val name = field("Name", "Customer name",
            InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_FLAG_CAP_WORDS, 120)
        val phone = field("Primary phone", "Include country code", InputType.TYPE_CLASS_PHONE, 25)
        val email = field("Email (optional)", "name@example.com",
            InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_EMAIL_ADDRESS, 254)
        val source = field("Source (optional)", "Website, referral…", InputType.TYPE_CLASS_TEXT, 100)
        val choices = statuses.entries.toList()
        var status = choices.firstOrNull()
        form.label("Lead status", bold = true, gap = 12)
        val picker = form.action(status?.value ?: "Company default", gap = 6) {}
        picker.isEnabled = choices.isNotEmpty()
        picker.setOnClickListener {
            hideKeyboard()
            AlertDialog.Builder(this).setTitle("Lead status")
                .setItems(choices.map { it.value }.toTypedArray()) { _, index ->
                    status = choices[index]
                    picker.text = choices[index].value
                }.show()
        }
        val error = form.label("", 14, red, gap = 8)
        error.accessibilityLiveRegion = android.view.View.ACCESSIBILITY_LIVE_REGION_POLITE
        form.action("Save lead", true, 10) {
            hideKeyboard()
            val draft = LeadDraft(name.text.toString(), phone.text.toString(),
                email.text.toString(), source.text.toString(), status?.key)
            val problem = draft.error()
            error.text = problem.orEmpty()
            if (problem != null) return@action
            run({ crm.session.authorized { token -> crm.api.createLead(token, draft) } },
                { error.text = it }) { saved ->
                listPosition = 0
                if (search.isBlank()) {
                    page = LeadPage(listOf(saved) + page.items.filterNot { it.id == saved.id }, page.cursor)
                } else {
                    search = saved.phone
                    page = LeadPage(listOf(saved), null)
                }
                detail(saved)
                toast("Lead saved. Call sync is optional.")
            }
        }
    }

    private fun detail(item: Lead) {
        back = ::showList
        header()
        content.action("‹  Back to leads", gap = 22) { showList() }
        content.label(item.name, 26, ink, true, 24)
        content.label(statuses[item.statusId] ?: "Unknown status", 14, blue, true, 4)
        val card = content.card(20)
        card.label("Primary phone", 13, muted)
        card.label(item.phone, 21, ink, true, 6)
        card.action("Open dialler", true, 16) { dial(item.phone) }
        card.action("Lead tasks", gap = 10) {
            startActivity(Intent(this, TasksActivity::class.java).putExtra("leadId", item.id)
                .putExtra("leadName", item.name))
        }
        card.action("Call history", gap = 10) {
            startActivity(Intent(this, CallsActivity::class.java).putExtra("leadId", item.id)
                .putExtra("leadName", item.name))
        }
        val selected = crm.callSync.selected(item.phone)
        if (selected) card.action("Check sync status", gap = 10) { checkSync(item) }
        card.action(if (selected) "Stop syncing this number" else "Sync business calls", gap = 10) {
            if (selected) {
                crm.callSync.remove(item.phone)
                detail(item)
            } else {
                AlertDialog.Builder(this).setTitle("Sync future calls with this number?")
                    .setMessage("Mergedialix reads your call log in the background. Only numbers you choose " +
                        "are shared with your company, excluding your personal exclusion list. " +
                        "This includes incoming, outgoing and missed calls, time and duration on either SIM. " +
                        "No audio is collected. Stop here or sign out to stop syncing.")
                    .setNegativeButton("Cancel", null)
                    .setPositiveButton("Allow sync") { _, _ ->
                        if (crm.callSync.permitted()) enableSync(item) else {
                            pendingLead = item
                            requestPermissions(arrayOf(android.Manifest.permission.READ_CALL_LOG), 101)
                        }
                    }.show()
            }
        }
        if (item.alternate.isNotBlank()) {
            card.action("Dial " + item.alternate, gap = 10) { dial(item.alternate) }
        }
        val fields = content.card()
        fields.value("Email", item.email)
        fields.value("Source", item.source)
        fields.value("Tags", item.tags.joinToString(" · "))
    }

    private fun checkSync(item: Lead, retry: BusinessCall? = null) {
        run({ crm.callSync.inspect(crm, item, retry) }, { error ->
            AlertDialog.Builder(this).setTitle("Sync check unavailable")
                .setMessage("$error Check status again before retrying.")
                .setPositiveButton("Close", null).show()
        }) { result ->
            val dialog = AlertDialog.Builder(this).setTitle("Call sync status")
                .setMessage(result.message).setNegativeButton("Close", null)
            result.retry?.let { call ->
                dialog.setPositiveButton("Retry this call") { _, _ -> checkSync(item, call) }
            }
            dialog.show()
        }
    }

    private fun enableSync(item: Lead) {
        if (!crm.callSync.approve(item.phone, crm.session.account)) {
            toast("Call sync unavailable. Check sign-in and call log permission.")
        }
        detail(item)
    }

    override fun onRequestPermissionsResult(requestCode: Int, permissions: Array<out String>, results: IntArray) {
        super.onRequestPermissionsResult(requestCode, permissions, results)
        if (requestCode != 101) return
        val item = pendingLead ?: return
        pendingLead = null
        enableSync(item)
    }

    private fun LinearLayout.value(title: String, text: String) {
        label(title, 13, muted, gap = if (childCount == 0) 0 else 16)
        label(text.ifBlank { "—" }, 16, ink, true, 3)
    }

    private fun dial(number: String) {
        try {
            startActivity(Intent(Intent.ACTION_DIAL, Uri.fromParts("tel", number, null)))
        } catch (_: ActivityNotFoundException) {
            toast("No dialler is available on this device.")
        }
    }
}
