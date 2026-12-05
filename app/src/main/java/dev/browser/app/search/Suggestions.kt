package dev.browser.app.search

import dev.browser.app.BrowserHost
import dev.browser.app.Privacy
import dev.browser.app.util.jsonOf
import okhttp3.OkHttpClient
import okhttp3.Request
import org.json.JSONArray
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit

/**
 * Search suggestions from the search engine. Only asked for when the user turned them on, because
 * what is typed goes to the engine while it is typed.
 */
object Suggestions {
    private val client = OkHttpClient.Builder()
        .connectTimeout(5, TimeUnit.SECONDS)
        .readTimeout(5, TimeUnit.SECONDS)
        .build()

    private val pool = Executors.newSingleThreadExecutor { r -> Thread(r, "suggestions").apply { isDaemon = true } }

    fun fetch(host: BrowserHost, query: String, engine: String) {
        val url = SearchEngines.suggestUrl(engine, query) ?: return
        pool.execute {
            val items = try {
                val request = Request.Builder().url(url).header("User-Agent", Privacy.userAgent(host.activity)).build()
                client.newCall(request).execute().use { r ->
                    if (r.isSuccessful) parse(r.body?.string().orEmpty()) else emptyList()
                }
            } catch (_: Exception) {
                emptyList()
            }
            if (items.isNotEmpty()) host.chrome.emit(jsonOf("t" to "suggest", "q" to query, "items" to JSONArray(items)))
        }
    }

    /** Every engine answers with [query, [suggestions]]. */
    private fun parse(body: String): List<String> {
        val list = try { JSONArray(body).optJSONArray(1) } catch (_: Exception) { null } ?: return emptyList()
        return (0 until list.length()).mapNotNull { list.optString(it).takeIf(String::isNotBlank) }.take(8)
    }
}
