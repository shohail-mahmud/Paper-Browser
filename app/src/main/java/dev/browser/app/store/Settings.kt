package dev.browser.app.store

import android.content.Context
import dev.browser.app.util.bool
import dev.browser.app.util.int
import dev.browser.app.util.jsonOf
import dev.browser.app.util.str
import org.json.JSONObject

/**
 * Every setting the Settings page shows. The defaults live here, in one place; the page asks for
 * them at start-up. Keys are the same names the page uses.
 */
class Settings private constructor(context: Context) {
    private val file = JsonFile(context, "settings.json")
    private val values = JSONObject()

    val defaults: JSONObject = jsonOf(
        "home.bookmarks" to true, "home.history" to true, "home.downloads" to true,
        "home.settings" to true, "home.today" to true,
        "home.engineLogo" to true, "home.newTab" to "home",

        "menu.newtab" to true, "menu.bookmarks" to true, "menu.history" to true,
        "menu.downloads" to true, "menu.tools" to true, "menu.calendar" to true,
        "menu.alarms" to true, "menu.about" to true,

        "tools.text" to true, "tools.shot" to true, "tools.color" to true,
        "tools.font" to true, "tools.element" to true, "tools.asset" to true,

        "search.engine" to "ddg", "search.suggestions" to true,
        "search.remoteSuggestions" to false, "search.fromAddressBar" to true,
        "search.engines" to "ddg,ddglite,startpage,brave,qwant,mojeek,ecosia,google,bing,wiki",

        "cal.firstDay" to 0, "cal.timeFormat" to 24, "cal.reminder" to 10, "cal.showDone" to true,

        "alarms.snooze" to 10, "alarms.sound" to "default", "alarms.missed" to "show",
        "alarms.background" to true,

        "general.startup" to "home", "updates.auto" to false,

        "privacy.etp" to "standard", "privacy.gpc" to true, "privacy.httpsOnly" to true,
        "privacy.clearOnExit" to false,

        "appearance.density" to "normal", "appearance.fullscreen" to false,

        "downloads.ask" to true,

        "a11y.zoom" to 100, "a11y.focus" to false, "a11y.reduceMotion" to false,
        "a11y.popups" to "fade"
    )

    init {
        val saved = file.load()
        for (key in defaults.keys()) {
            values.put(key, if (saved.has(key)) saved.get(key) else defaults.get(key))
        }
    }

    fun all(): JSONObject = JSONObject(values.toString())

    fun get(key: String): Any = values.get(key)

    fun bool(key: String): Boolean = values.bool(key, defaults.bool(key))

    fun int(key: String): Int = values.int(key, defaults.int(key))

    fun str(key: String): String = values.str(key, defaults.str(key))

    fun set(key: String, value: Any) {
        if (!defaults.has(key)) return
        val coerced: Any = when (val d = defaults.get(key)) {
            is Boolean -> value as? Boolean ?: (value.toString() == "true")
            is Int -> (value as? Number)?.toInt() ?: value.toString().toDoubleOrNull()?.toInt() ?: d
            else -> value.toString()
        }
        values.put(key, coerced)
        file.save(values)
    }

    fun reset(keys: List<String>) {
        for (k in keys) if (defaults.has(k)) values.put(k, defaults.get(k))
        file.save(values)
    }

    fun flush() = file.flush()

    companion object {
        @Volatile
        private var instance: Settings? = null

        /** One store per process: the alarm receiver reads and writes the same values. */
        fun get(context: Context): Settings = instance ?: synchronized(this) {
            instance ?: Settings(context.applicationContext).also { instance = it }
        }
    }
}
