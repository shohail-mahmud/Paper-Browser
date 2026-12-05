package dev.browser.app

import android.content.Context
import android.net.Uri
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import java.io.ByteArrayInputStream
import java.util.concurrent.atomic.AtomicInteger

/**
 * Domain blocklist (Peter Lowe's ad servers + EasyPrivacy domain rules, ~46k hosts, ~1 MB in assets,
 * ~250 KB inside the APK). Lookup walks up the host: a.b.example.com -> b.example.com -> example.com.
 */
object Blocklist {
    @Volatile private var set: HashSet<String> = HashSet()

    @Volatile var loaded = false
        private set

    @Volatile var size = 0
        private set

    fun load(ctx: Context) {
        val s = HashSet<String>(64_000)
        runCatching {
            ctx.assets.open("blocklist.txt").bufferedReader().useLines { lines -> lines.forEach { if (it.isNotEmpty()) s.add(it) } }
        }
        set = s
        size = s.size
        loaded = s.isNotEmpty()
    }

    fun isBlocked(host: String?): Boolean {
        if (!loaded || host.isNullOrEmpty()) return false
        val s = set
        var h: String = host.lowercase()
        while (true) {
            if (s.contains(h)) return true
            val dot = h.indexOf('.')
            if (dot < 0 || h.indexOf('.', dot + 1) < 0) return false // never test a bare TLD
            h = h.substring(dot + 1)
        }
    }
}

/** What the engine layer is allowed to do, kept in one place so the privacy story is easy to audit. */
object Privacy {
    val EMPTY = ByteArray(0)
    fun emptyResponse() = WebResourceResponse("text/plain", "utf-8", 200, "OK", mapOf("Cache-Control" to "no-store"), ByteArrayInputStream(EMPTY))
    fun emptyJson() = WebResourceResponse("application/json", "utf-8", 200, "OK", mapOf("Cache-Control" to "no-store"), ByteArrayInputStream("{}".toByteArray()))

    /** Request headers added to every page load we start. (WebView cannot add headers to sub-requests.) */
    val HEADERS = mapOf("Sec-GPC" to "1", "DNT" to "1")

    private val TRACKING = Regex("^(utm_[a-z]+|fbclid|gclid|gclsrc|dclid|msclkid|mc_eid|mc_cid|igshid|yclid|_hsenc|_hsmi|vero_id|oly_enc_id|oly_anon_id|ref_src|ref_url|twclid|wickedid|spm|s_cid)$", RegexOption.IGNORE_CASE)

    /** Returns the URL without tracking parameters, or the same string when nothing was removed. */
    fun clean(url: String): String {
        val u = Uri.parse(url)
        if (u.isOpaque || u.query == null) return url
        val names = u.queryParameterNames
        if (names.none { TRACKING.matches(it) }) return url
        val b = u.buildUpon().clearQuery()
        for (n in names) if (!TRACKING.matches(n)) for (v in u.getQueryParameters(n)) b.appendQueryParameter(n, v)
        return b.build().toString()
    }

    private val IP = Regex("^\\d{1,3}(\\.\\d{1,3}){3}$")

    /** Hosts that are never upgraded to https: LAN addresses, localhost and single-label names (routers, NAS). */
    fun isLocal(host: String?): Boolean {
        if (host == null) return true
        if (IP.matches(host) || host.contains(':')) return true
        return host == "localhost" || !host.contains('.') || host.endsWith(".local") || host.endsWith(".lan") || host.endsWith(".home")
    }

    /**
     * The system WebView's user agent with the device model and the "wv" marker removed, so pages see
     * one common browser instead of a rare model name. Keeps the real Chrome version (sites check it).
     * The "Mozilla/5.0" and "like Gecko" words are part of every browser's user agent; sites test for them.
     */
    fun userAgent(ctx: Context, desktop: Boolean = false): String {
        val def = WebSettings.getDefaultUserAgent(ctx)
        val chrome = Regex("Chrome/([\\d.]+)").find(def)?.groupValues?.get(1) ?: "120.0.0.0"
        return if (desktop) "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/$chrome Safari/537.36"
        else "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/$chrome Mobile Safari/537.36"
    }
}

/**
 * The protections the engine can switch. The Settings page's four privacy controls decide which
 * of them are on; the rest are always on. [default] is the value before the user has chosen.
 */
enum class Opt(val key: String, val title: String, val default: Boolean = true) {
    TRACKERS("trackers", "Block ads and trackers"),
    COOKIE_BANNERS("banners", "Hide cookie pop-ups"),
    YOUTUBE_ADS("youtube_ads", "Block YouTube ads"),
    AD_COSMETIC("hide_ads", "Hide ad spaces"),
    POPUPS("popups", "Block pop-ups"),
    AUTOPLAY("autoplay", "Block autoplay"),
    THIRD_PARTY_COOKIES("tp_cookies", "Block third-party cookies"),
    CLEAN_LINKS("clean_links", "Clean tracking links"),
    REFERRER("referrer", "Hide where you came from"),
    GPC("gpc", "Send Global Privacy Control"),
    FINGERPRINT("fingerprint", "Fingerprint protection"),
    WEBRTC("webrtc", "Block WebRTC leaks", default = false),
    COMMON_IDENTITY("identity", "Common browser identity"),
    HTTPS_UPGRADE("https", "Upgrade to HTTPS"),
    LOCATION("location", "Block location"),
    FORMS("forms", "Don't save passwords or forms"),
    ASK_DOWNLOAD("ask_download", "Ask before downloading"),
    WIPE_EXIT("wipe_exit", "Wipe data at exit"),
    SAFE_BROWSING("safe_browsing", "Warn about dangerous sites", default = false),
    LITE("lite", "Lite mode (no images)", default = false)
}

/** Counts blocked requests across threads; the tab reads it. */
class BlockCounter { val n = AtomicInteger() }
