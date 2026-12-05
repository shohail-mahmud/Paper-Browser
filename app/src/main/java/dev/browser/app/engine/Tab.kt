package dev.browser.app.engine

import android.net.Uri
import android.webkit.WebView
import android.widget.FrameLayout
import dev.browser.app.util.jsonOf
import org.json.JSONObject
import java.util.concurrent.atomic.AtomicInteger

/**
 * One tab: the page it shows, the WebView that holds it and the frame that clips it to the part
 * of the window where pages are drawn.
 */
class Tab(val id: Int, val holder: FrameLayout, var browser: WebView) {
    var url: String = ""
    var title: String = ""
    var loading: Boolean = false
    var progress: Int = 0
    var favicon: String? = null

    /** Requests to trackers that the page's scripts made and that were blocked. */
    var pageBlocked: Int = 0

    /** Requests that the engine itself blocked (the blocklist and the ad rules). */
    val blockedCount = AtomicInteger()

    var canBack: Boolean = false
    var canForward: Boolean = false

    /** Set after back() or forward() so the next committed page is not taken for a new visit. */
    var stepping: Int = 0

    /** Whether the start-up script has run in the document that is loading now. */
    var injected: Boolean = false

    /** The plain address to try when the secure one fails. */
    var httpFallback: String? = null

    /** A colour, font or element picker is open on the page. */
    var picking: Boolean = false

    /** Counts the pages this tab has started. The page script numbers its messages from 1 again on
     *  every page, so the number is only unique together with this. */
    var epoch: Int = 0

    /** The tool the user started on this tab. A page may only answer for that tool; anything it
     *  sends on its own is ignored, so it cannot put dialogs on the screen or start a capture. */
    var toolWanted: String? = null

    /** The last icon that was sent to the interface, so the same one is not sent twice. */
    var lastIcon: String? = null

    /** The address shown in the tab strip tooltip and the address bar. */
    fun host(): String = try {
        Uri.parse(url).host?.removePrefix("www.") ?: ""
    } catch (_: Exception) {
        ""
    }

    fun letter(): String = host().firstOrNull()?.uppercase() ?: "•"

    fun blocked(): Int = maxOf(blockedCount.get(), pageBlocked)

    fun describe(): JSONObject {
        val h = host()
        return jsonOf(
            "id" to id,
            "kind" to "web",
            "url" to url,
            "title" to title.ifBlank { h.ifBlank { "New tab" } },
            "host" to h,
            "k" to letter(),
            "loading" to loading,
            "progress" to progress,
            "canBack" to canBack,
            "canFwd" to canForward,
            "fav" to favicon,
            "blocked" to blocked()
        )
    }

    companion object {
        fun isWeb(url: String): Boolean = url.startsWith("http://") || url.startsWith("https://")
    }
}
