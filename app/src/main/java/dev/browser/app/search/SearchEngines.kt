package dev.browser.app.search

import dev.browser.app.util.jsonOf
import org.json.JSONObject
import java.net.URLEncoder

/**
 * The search engines. DuckDuckGo is the default; the user's own choice is kept in the settings.
 * Each entry has the address a query goes to and, where one exists, the address that returns
 * suggestions as JSON.
 */
object SearchEngines {
    data class Engine(val id: String, val name: String, val search: String, val suggest: String? = null)

    val all = listOf(
        Engine("ddg", "DuckDuckGo", "https://duckduckgo.com/?q={q}", "https://ac.duckduckgo.com/ac/?q={q}&type=list"),
        Engine("ddglite", "DuckDuckGo Lite", "https://lite.duckduckgo.com/lite/?q={q}"),
        Engine("startpage", "Startpage", "https://www.startpage.com/do/search?q={q}"),
        Engine("brave", "Brave Search", "https://search.brave.com/search?q={q}", "https://search.brave.com/api/suggest?q={q}"),
        Engine("qwant", "Qwant", "https://www.qwant.com/?q={q}"),
        Engine("mojeek", "Mojeek", "https://www.mojeek.com/search?q={q}"),
        Engine("ecosia", "Ecosia", "https://www.ecosia.org/search?q={q}"),
        Engine("google", "Google", "https://www.google.com/search?q={q}"),
        Engine("bing", "Bing", "https://www.bing.com/search?q={q}", "https://api.bing.com/osjson.aspx?query={q}"),
        Engine("wiki", "Wikipedia", "https://en.wikipedia.org/w/index.php?search={q}")
    )

    private val byId = all.associateBy { it.id }

    fun get(id: String): Engine = byId[id] ?: all.first()

    fun url(id: String, query: String): String = get(id).search.replace("{q}", encode(query))

    fun suggestUrl(id: String, query: String): String? = get(id).suggest?.replace("{q}", encode(query))

    fun describe(): List<JSONObject> = all.map {
        jsonOf("id" to it.id, "name" to it.name, "search" to it.search, "suggest" to it.suggest)
    }

    private fun encode(q: String): String = URLEncoder.encode(q, Charsets.UTF_8).replace("+", "%20")
}
