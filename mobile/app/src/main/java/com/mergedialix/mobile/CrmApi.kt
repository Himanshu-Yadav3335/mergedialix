package com.mergedialix.mobile

import android.net.Uri
import org.json.JSONObject
import org.json.JSONArray
import java.time.Instant
import java.net.HttpURLConnection
import java.net.URL

data class Lead(
    val id: String, val name: String, val phone: String, val statusId: String,
    val alternate: String, val email: String, val source: String, val tags: List<String>
)
data class LeadPage(val items: List<Lead>, val cursor: String?)

private fun JSONObject.text(key: String) = if (isNull(key)) "" else getString(key)

class CrmApi internal constructor(private val reminders: ReminderStore? = null) : AuthApi {
    private fun request(path: String, body: JSONObject? = null, bearer: String? = null,
                        method: String = "POST"): JSONObject {
        val connection = URL(BuildConfig.API_URL + path).openConnection() as HttpURLConnection
        try {
            connection.instanceFollowRedirects = false
            connection.useCaches = false
            connection.connectTimeout = 15000
            connection.readTimeout = 30000
            connection.setRequestProperty("Accept", "application/json")
            if (bearer != null) connection.setRequestProperty("Authorization", "Bearer " + bearer)
            if (body != null) {
                connection.requestMethod = method
                connection.doOutput = true
                connection.setRequestProperty("Content-Type", "application/json; charset=utf-8")
                connection.outputStream.use { it.write(body.toString().toByteArray()) }
            }
            val status = connection.responseCode
            if (status !in 200..299) {
                val error = connection.errorStream?.bufferedReader()?.use { it.readText() }
                val code = runCatching { JSONObject(error ?: "{}").optString("code") }.getOrDefault("")
                val message = when (code) {
                    "INVALID_CREDENTIALS" -> "Incorrect email or password."
                    "INVALID_OTP" -> "That code is incorrect or expired."
                    "ACCOUNT_DEACTIVATED" -> "Your account has been deactivated."
                    "AMBIGUOUS_PHONE_ACCOUNT" -> "Use email sign-in for this account."
                    else -> when (status) {
                        400 -> "Check your details and try again."
                        403 -> "You do not have access."
                        404 -> "This record is no longer available."
                        429 -> "Too many attempts. Please wait before retrying."
                        else -> "The server could not complete the request."
                    }
                }
                throw ApiFailure(status, code, message)
            }
            val response = connection.inputStream.bufferedReader().use { JSONObject(it.readText()) }
            if (body != null && (path == "/tasks" || path.startsWith("/tasks/"))) {
                // A local notification failure must never cause a successful server write to be replayed.
                runCatching { reminders?.changed(response.reminderTask()) }
            }
            return response
        } finally {
            connection.disconnect()
        }
    }

    private fun authenticate(path: String, input: JSONObject): Tokens {
        val response = request("/auth/" + path, input)
        val user = response.getJSONObject("user")
        val account = user.getString("companyId") + "/" + user.getString("id")
        reminders?.identify(account)
        return Tokens(response.getString("accessToken"), response.getString("refreshToken"), account)
    }

    override fun login(email: String, password: String) =
        authenticate("login", JSONObject().put("email", email).put("password", password))

    override fun requestOtp(phone: String) {
        request("/auth/otp/request", JSONObject().put("phone", phone))
    }

    override fun verifyOtp(phone: String, otp: String) =
        authenticate("otp/verify", JSONObject().put("phone", phone).put("otp", otp))

    override fun refresh(token: String) = authenticate("refresh", JSONObject().put("refreshToken", token))

    override fun logout(token: String) {
        request("/auth/logout", JSONObject().put("refreshToken", token))
    }

    private fun call(row: JSONObject) = CallRecord(
        row.getString("id"), row.text("leadId").ifEmpty { null }, row.getString("phone"),
        row.getString("direction"), java.time.Instant.parse(row.getString("startedAt")),
        row.getInt("durationSeconds"), row.text("disposition"), row.text("note"), row.text("deviceCallId")
    )

    internal fun calls(access: String, filter: CallFilter, cursor: String?): CallPage {
        val query = Uri.Builder()
        filter.params(cursor).forEach { (key, value) -> query.appendQueryParameter(key, value) }
        val result = request("/calls?" + query.build().encodedQuery, bearer = access)
        val rows = result.getJSONArray("items")
        return CallPage(List(rows.length()) { call(rows.getJSONObject(it)) },
            result.text("nextCursor").ifEmpty { null })
    }

    internal fun updateCall(access: String, record: CallRecord, changes: Map<String, String?>): CallRecord {
        val body = JSONObject()
        changes.forEach { (key, value) -> body.put(key, value ?: JSONObject.NULL) }
        return call(request("/calls/" + Uri.encode(record.id), body, access, "PATCH"))
    }

    internal fun tasks(access: String, filter: TaskFilter, cursor: String?): TaskPage =
        taskWindow(filter.day, cursor) { after ->
            val query = Uri.Builder()
            filter.params(after).forEach { (key, value) -> query.appendQueryParameter(key, value) }
            val response = request("/tasks?" + query.build().encodedQuery, bearer = access)
            val items = response.getJSONArray("items")
            TaskPage(List(items.length()) { index ->
                val row = items.getJSONObject(index)
                TaskItem(row.getString("id"), row.getString("leadId"), row.getString("title"),
                    java.time.Instant.parse(row.getString("dueAt")), row.text("note"), row.getString("status"))
            }, response.text("nextCursor").ifEmpty { null })
        }

    internal fun changeTask(access: String, id: String, changes: Map<String, String?>) {
        val body = JSONObject()
        changes.forEach { (key, value) -> body.put(key, value ?: JSONObject.NULL) }
        request("/tasks/" + Uri.encode(id), body, access, "PATCH")
    }

    internal fun completeTask(access: String, id: String) {
        request("/tasks/" + Uri.encode(id) + "/complete", JSONObject(), access)
    }

    internal fun schedule(access: String, task: FollowUp) {
        request("/tasks", JSONObject(task.fields()), access)
    }

    internal fun reminderTasks(access: String, leadId: String? = null, due: String? = null,
                               visit: (ReminderTask) -> Boolean) {
        val query = Uri.Builder().appendQueryParameter("limit", "100")
        if (leadId != null) query.appendQueryParameter("leadId", leadId)
        if (due != null) query.appendQueryParameter("due", due)
        val base = query.build()
        var cursor = ""
        do {
            val page = base.buildUpon()
            if (cursor.isNotEmpty()) page.appendQueryParameter("cursor", cursor)
            val response = request("/tasks?" + page.build().encodedQuery, bearer = access)
            val items = response.getJSONArray("items")
            for (index in 0 until items.length()) {
                if (!visit(items.getJSONObject(index).reminderTask())) return
            }
            val next = response.text("nextCursor")
            check(next.isEmpty() || next != cursor)
            cursor = next
        } while (cursor.isNotEmpty())
    }

    internal fun exclusions(access: String): Set<String> {
        val numbers = request("/users/me/excluded-numbers", bearer = access).getJSONArray("numbers")
        return (0 until numbers.length()).map { numbers.getString(it) }.toSet()
    }

    internal fun upload(access: String, calls: List<BusinessCall>): List<Receipt> {
        val items = JSONArray()
        for (call in calls) items.put(JSONObject()
            .put("deviceCallId", call.deviceId).put("phone", call.phone)
            .put("startedAt", Instant.ofEpochMilli(call.date).toString())
            .put("direction", call.direction).put("durationSeconds", call.duration))
        val results = request("/calls/sync", JSONObject().put("calls", items), access)
            .getJSONArray("results")
        return List(results.length()) {
            val item = results.getJSONObject(it)
            Receipt(item.getInt("index"), item.getString("deviceCallId"), item.getString("status"))
        }
    }

    fun statuses(access: String): Map<String, String> {
        val rows = request("/lead-statuses", bearer = access).getJSONArray("items")
        return (0 until rows.length()).associate {
            val item = rows.getJSONObject(it)
            item.getString("id") to item.getString("name")
        }
    }

    private fun lead(item: JSONObject): Lead {
        val tags = item.getJSONArray("tags")
        return Lead(
            item.getString("id"), item.getString("name"), item.getString("phone"),
            item.getString("statusId"), item.text("altPhone"), item.text("email"),
            item.text("source"), List(tags.length()) { tags.getString(it) }
        )
    }

    fun detail(access: String, id: String) = lead(request("/leads/" + Uri.encode(id), bearer = access))

    internal fun createLead(access: String, draft: LeadDraft): Lead {
        try {
            return lead(request("/leads", JSONObject(draft.fields()), access))
        } catch (error: ApiFailure) {
            val message = leadSaveError(error.code) ?: throw error
            throw ApiFailure(error.status, error.code, message)
        }
    }

    private var supportsNameFilter = true

    fun leads(access: String, search: String, cursor: String?): LeadPage {
        val byName = search.isNotBlank() && !search.matches(Regex("[+0-9 ()-]+"))
        if (byName && supportsNameFilter) {
            try {
                return page(access, "name", search, cursor)
            } catch (error: ApiFailure) {
                // Older API deployments reject the name filter as an unknown query parameter.
                if (error.status != 400 || error.code != "VALIDATION_ERROR") throw error
                supportsNameFilter = false
            }
        }
        if (byName) {
            val data = page(access, null, "", cursor)
            return data.copy(items = data.items.filter { it.name.contains(search, ignoreCase = true) })
        }
        return page(access, if (search.isBlank()) null else "phone", search, cursor)
    }

    private fun page(access: String, field: String?, search: String, cursor: String?): LeadPage {
        val query = Uri.Builder().appendQueryParameter("limit", "25")
        if (field != null) query.appendQueryParameter(field, search)
        if (cursor != null) query.appendQueryParameter("cursor", cursor)
        val response = request("/leads?" + query.build().encodedQuery, bearer = access)
        val rows = response.getJSONArray("items")
        return LeadPage(List(rows.length()) { lead(rows.getJSONObject(it)) },
            response.text("nextCursor").ifEmpty { null })
    }
}
