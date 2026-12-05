package dev.browser.app.store

import android.content.Context
import dev.browser.app.util.arr
import dev.browser.app.util.jsonOf
import dev.browser.app.util.objects
import dev.browser.app.util.str
import org.json.JSONArray
import org.json.JSONObject
import java.net.URI

/** Pages visited, newest first. Kept on this device only. */
class History(context: Context) {
    private val file = JsonFile(context, "history.json")
    private val root = file.load()
    private val entries = root.arr("entries")

    fun add(url: String, title: String) {
        if (!url.startsWith("http://") && !url.startsWith("https://")) return
        val last = entries.optJSONObject(0)
        if (last != null && last.str("url") == url) {
            if (title.isNotBlank() && last.str("title") != title) {
                last.put("title", title)
                file.save(root)
            }
            return
        }
        entries.put(0, jsonOf("url" to url, "title" to title.ifBlank { host(url) }, "time" to System.currentTimeMillis()))
        while (entries.length() > MAX) entries.remove(entries.length() - 1)
        file.save(root)
    }

    fun all(limit: Int = 500): List<JSONObject> = entries.objects().take(limit)

    /** The most recent page of each site, for the address bar's "Recent" list. */
    fun recentSites(limit: Int = 8): List<JSONObject> {
        val seen = LinkedHashMap<String, JSONObject>()
        for (e in entries.objects()) {
            val h = host(e.str("url"))
            if (h.isBlank() || seen.containsKey(h)) continue
            seen[h] = jsonOf(
                "t" to e.str("title").ifBlank { h },
                "u" to displayUrl(e.str("url")),
                "url" to e.str("url"),
                "k" to (h.firstOrNull()?.uppercase() ?: "•")
            )
            if (seen.size >= limit) break
        }
        return seen.values.toList()
    }

    fun clear() {
        root.put("entries", JSONArray())
        file.save(root)
    }

    fun remove(url: String) {
        for (i in entries.length() - 1 downTo 0) {
            if (entries.optJSONObject(i)?.str("url") == url) {
                entries.remove(i)
                file.save(root)
                return
            }
        }
    }

    fun flush() = file.flush()

    companion object {
        private const val MAX = 3000

        fun host(url: String): String = try {
            URI(url).host?.removePrefix("www.") ?: ""
        } catch (_: Exception) {
            ""
        }

        fun displayUrl(url: String): String =
            url.removePrefix("https://").removePrefix("http://").removeSuffix("/")
    }
}

/** Saved pages. */
class Bookmarks(context: Context) {
    private val file = JsonFile(context, "bookmarks.json")
    private val root = file.load()
    private val items = root.arr("items")

    fun all(): List<JSONObject> = items.objects().map {
        jsonOf("t" to it.str("title"), "u" to History.displayUrl(it.str("url")), "url" to it.str("url"), "k" to it.str("k"))
    }

    fun has(url: String): Boolean = items.objects().any { it.str("url") == url }

    /** Adds the page, or removes it when it is already saved. Returns true when it is now saved. */
    fun toggle(url: String, title: String): Boolean {
        val idx = (0 until items.length()).firstOrNull { items.optJSONObject(it)?.str("url") == url }
        if (idx != null) {
            items.remove(idx)
            file.save(root)
            return false
        }
        val h = History.host(url)
        items.put(0, jsonOf("url" to url, "title" to title.ifBlank { h }, "k" to (h.firstOrNull()?.uppercase() ?: "•")))
        file.save(root)
        return true
    }

    fun remove(url: String) {
        val idx = (0 until items.length()).firstOrNull { items.optJSONObject(it)?.str("url") == url } ?: return
        items.remove(idx)
        file.save(root)
    }

    fun flush() = file.flush()
}

/** Words typed into the search box, newest first. */
class RecentSearches(context: Context) {
    private val file = JsonFile(context, "searches.json")
    private val root = file.load()
    private val items = root.arr("items")

    fun all(): List<String> = (0 until items.length()).mapNotNull { items.optString(it).takeIf(String::isNotBlank) }

    fun add(q: String) {
        val text = q.trim()
        if (text.isBlank()) return
        val existing = (0 until items.length()).firstOrNull { items.optString(it).equals(text, ignoreCase = true) }
        if (existing != null) items.remove(existing)
        items.put(0, text)
        while (items.length() > 10) items.remove(items.length() - 1)
        file.save(root)
    }

    fun clear() {
        root.put("items", JSONArray())
        file.save(root)
    }

    fun remove(q: String) {
        val text = q.trim()
        if (text.isBlank()) return
        for (i in items.length() - 1 downTo 0) {
            if (items.optString(i).equals(text, ignoreCase = true)) {
                items.remove(i)
                file.save(root)
                return
            }
        }
    }

    fun flush() = file.flush()
}
