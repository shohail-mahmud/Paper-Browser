package dev.browser.app.engine

import android.graphics.Bitmap
import android.graphics.Color
import android.net.Uri
import android.net.http.SslError
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.os.Message
import android.view.View
import android.view.ViewGroup
import android.webkit.ConsoleMessage
import android.webkit.CookieManager
import android.webkit.GeolocationPermissions
import android.webkit.JsResult
import android.webkit.PermissionRequest
import android.webkit.RenderProcessGoneDetail
import android.webkit.SslErrorHandler
import android.webkit.ValueCallback
import org.json.JSONArray
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout
import androidx.webkit.ScriptHandler
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature
import dev.browser.app.AdRules
import dev.browser.app.Blocklist
import dev.browser.app.BrowserHost
import dev.browser.app.Opt
import dev.browser.app.Privacy
import dev.browser.app.util.Js
import dev.browser.app.util.jsonOf
import dev.browser.app.util.str
import org.json.JSONObject
import java.net.URLDecoder
import java.util.Base64
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicBoolean

/**
 * The WebViews that show web pages, one per tab. Every listener here runs on the main thread
 * unless it says otherwise.
 *
 * Pages talk to the app through a small channel: a script in the page points a hidden frame at
 * `browser-host://<command>?<parameters>`, and the navigation is read here as a message. Nothing
 * is added to the page's `window`, so a site cannot tell this browser apart by looking for a
 * bridge object.
 */
class TabManager(private val app: BrowserHost, private val root: ViewGroup) {
    private val tabs = LinkedHashMap<Int, Tab>()
    private var seq = 1
    private val main = Handler(Looper.getMainLooper())
    private val iconPool = Executors.newSingleThreadExecutor { r -> Thread(r, "favicons").apply { isDaemon = true } }
    private val docScripts = HashMap<Int, MutableList<ScriptHandler>>()
    private val blockedQueued = AtomicBoolean(false)

    /** Ids of the page messages that were handled, so one message is never handled twice. Each id
     *  is the tab, the page it was sent from and the number the page gave it. */
    private val seen = LinkedHashSet<String>()

    /** A message that is too long for one navigation arrives in numbered parts. */
    private class Parts(val of: Int) {
        private val items = arrayOfNulls<String>(of)
        private var got = 0
        private var size = 0

        /** Adds one part; true when all parts are in. */
        fun add(seq: Int, data: String): Boolean {
            if (seq !in 0 until of || items[seq] != null || size + data.length > MAX_PART_BYTES) return false
            items[seq] = data
            got++
            size += data.length
            return got == of
        }

        fun text(): String = items.joinToString("") { it ?: "" }
    }

    private val toolParts = HashMap<String, Parts>()
    private val blobParts = HashMap<String, Parts>()

    private fun asset(name: String): String =
        runCatching { app.activity.assets.open(name).bufferedReader().use { it.readText() } }.getOrDefault("")

    private val privacyJs = asset("privacy.js")
    private val adJs = asset("adblock.js")
    private val pageJs = asset("scripts/page-start.js")
    private val docStart = WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT)

    /** The script every page gets as soon as its document exists. */
    private val startScript: String get() = "window.__browserConfig=${app.pageStartConfig()};\n$pageJs"

    fun all(): List<Tab> = tabs.values.toList()

    fun get(id: Int): Tab? = tabs[id]

    fun create(): Tab {
        val holder = FrameLayout(root.context)
        holder.visibility = View.GONE
        val web = WebView(root.context)
        holder.addView(web, FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT))
        root.addView(holder, FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT))
        val tab = Tab(seq++, holder, web)
        tabs[tab.id] = tab
        configure(tab)
        return tab
    }

    fun close(id: Int) {
        val tab = tabs.remove(id) ?: return
        docScripts.remove(id)?.forEach { runCatching { it.remove() } }
        root.removeView(tab.holder)
        runCatching { tab.browser.stopLoading(); tab.browser.destroy() }
        if (app.activeId == id) app.activeId = 0
        app.chrome.emit(jsonOf("t" to "tab.closed", "id" to id))
    }

    /** Loads [url] in a tab. Local files are never loaded in a page WebView. */
    fun navigate(id: Int, url: String, upgrade: Boolean = false) {
        val tab = tabs[id] ?: return
        if (url.isBlank() || url.startsWith("file:")) return
        tab.loading = true
        tab.progress = 0
        tab.stepping = 0
        push(tab)
        app.openUrl(tab, url, upgrade)
    }

    fun back(id: Int) = step(id, -1)

    fun forward(id: Int) = step(id, 1)

    private fun step(id: Int, direction: Int) {
        val tab = tabs[id] ?: return
        val moved = if (direction < 0) tab.browser.canGoBack() else tab.browser.canGoForward()
        if (!moved) return
        tab.stepping = direction
        if (direction < 0) tab.browser.goBack() else tab.browser.goForward()
    }

    fun reload(id: Int) {
        val tab = tabs[id] ?: return
        tab.loading = true
        tab.progress = 0
        push(tab)
        tab.browser.reload()
    }

    fun stop(id: Int) {
        val tab = tabs[id] ?: return
        tab.browser.stopLoading()
        tab.loading = false
        push(tab)
    }

    fun setZoom(id: Int, zoom: Int) {
        val tab = tabs[id] ?: return
        tab.browser.evaluateJavascript("document.documentElement.style.zoom='${zoom / 100.0}'", null)
    }

    fun clearSiteData() {
        runCatching {
            val cm = CookieManager.getInstance()
            cm.removeAllCookies(null)
            cm.flush()
        }
        runCatching { android.webkit.WebStorage.getInstance().deleteAllData() }
        for (tab in tabs.values) {
            runCatching { tab.browser.clearCache(true); tab.browser.clearFormData(); tab.browser.clearHistory() }
        }
    }

    fun shutdown() {
        for (tab in tabs.values) {
            docScripts.remove(tab.id)?.forEach { runCatching { it.remove() } }
            runCatching { tab.browser.stopLoading(); tab.browser.destroy() }
        }
        tabs.clear()
        iconPool.shutdownNow()
    }

    /** Starts one of the page tools in a tab. The page answers through the host channel. */
    fun runTool(id: Int, name: String) {
        val tab = tabs[id] ?: return
        if (name !in TOOLS) return
        tab.toolWanted = name
        tab.browser.evaluateJavascript("window.__browserTool&&window.__browserTool(${Js.quote(name)})", null)
    }

    /** A picker that is open on a page is closed by the Back button. */
    fun cancelTool(id: Int) {
        val tab = tabs[id] ?: return
        tab.toolWanted = null
        tab.browser.evaluateJavascript("window.__browserToolCancel&&window.__browserToolCancel()", null)
    }

    // ------------------------------------------------------------------ WebView set-up

    @Suppress("SetJavaScriptEnabled")
    private fun configure(tab: Tab) {
        val web = tab.browser
        web.setBackgroundColor(Color.BLACK)          // no white flash while a page loads
        web.overScrollMode = View.OVER_SCROLL_NEVER
        web.isVerticalScrollBarEnabled = false
        web.isHorizontalScrollBarEnabled = false
        web.isSaveEnabled = false
        web.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            databaseEnabled = false
            // Privacy: nothing local, nothing shared with other apps.
            allowFileAccess = false
            allowContentAccess = false
            allowFileAccessFromFileURLs = false
            allowUniversalAccessFromFileURLs = false
            mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
            setSupportZoom(false)
            builtInZoomControls = false
            displayZoomControls = false
            setSupportMultipleWindows(true)           // pop-ups are intercepted in onCreateWindow
            javaScriptCanOpenWindowsAutomatically = false
            useWideViewPort = true
            loadWithOverviewMode = false
            defaultTextEncodingName = "utf-8"
        }
        web.setDownloadListener { u, _, cd, mime, len -> app.onDownloadRequested(tab, u, cd, mime, len) }
        web.webViewClient = PageClient(tab)
        web.webChromeClient = PageChrome(tab)
        applyPrivacy(tab)
    }

    /** Pushes every protection switch into a tab's WebView. Runs for each new WebView and whenever a switch changes. */
    fun applyPrivacy(tab: Tab) {
        val web = tab.browser
        val s = web.settings
        s.saveFormData = false
        s.savePassword = false
        s.setGeolocationEnabled(false)
        s.mediaPlaybackRequiresUserGesture = true
        s.blockNetworkImage = false
        s.userAgentString = Privacy.userAgent(web.context)
        // Safe Browsing sends hashes of visited sites to Google, so it stays off.
        if (Build.VERSION.SDK_INT >= 26) s.safeBrowsingEnabled = false
        CookieManager.getInstance().setAcceptCookie(true)
        CookieManager.getInstance().setAcceptThirdPartyCookies(web, !app.has(Opt.THIRD_PARTY_COOKIES))
        docScripts.remove(tab.id)?.forEach { runCatching { it.remove() } }
        if (!docStart) return
        val list = ArrayList<ScriptHandler>()
        privacyScript()?.let { js -> runCatching { WebViewCompat.addDocumentStartJavaScript(web, js, setOf("*")) }.getOrNull()?.let(list::add) }
        adScript()?.let { js -> runCatching { WebViewCompat.addDocumentStartJavaScript(web, js, setOf("*")) }.getOrNull()?.let(list::add) }
        runCatching { WebViewCompat.addDocumentStartJavaScript(web, startScript, setOf("*")) }.getOrNull()?.let(list::add)
        docScripts[tab.id] = list
    }

    fun applyPrivacy() = tabs.values.forEach { applyPrivacy(it) }

    /** The privacy script with this moment's switches in front of it. Null when nothing needs injecting. */
    private fun privacyScript(): String? {
        val fp = app.has(Opt.FINGERPRINT); val ref = app.has(Opt.REFERRER); val ban = app.has(Opt.COOKIE_BANNERS)
        val rtc = app.has(Opt.WEBRTC); val ping = app.has(Opt.CLEAN_LINKS)
        if (!(fp || ref || ban || rtc || ping) || privacyJs.isEmpty()) return null
        return "window.__wyCfg={fp:$fp,ref:$ref,banners:$ban,rtc:$rtc,ping:$ping};$privacyJs"
    }

    /** The ad script with this moment's switches in front of it. Null when every ad switch is off. */
    private fun adScript(): String? {
        val yt = app.has(Opt.YOUTUBE_ADS); val cos = app.has(Opt.AD_COSMETIC)
        if (!(yt || cos) || adJs.isEmpty()) return null
        return "window.__wyAd={yt:$yt,cos:$cos,allow:[]};$adJs"
    }

    /** Without document-start scripts the layers run as early as they can (each guards against running twice). */
    private fun injectNow(view: WebView) {
        privacyScript()?.let { view.evaluateJavascript(it, null) }
        adScript()?.let { view.evaluateJavascript(it, null) }
        view.evaluateJavascript(startScript, null)
    }

    /** A WebView whose renderer is gone cannot be reused: build a new one and load the page again. */
    private fun rebuild(tab: Tab) {
        val old = tab.browser
        val url = tab.url
        val holder = tab.holder
        holder.removeView(old)
        runCatching { old.destroy() }
        val web = WebView(holder.context)
        holder.addView(web, 0, FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT))
        tab.browser = web
        tab.injected = false
        configure(tab)
        app.relayout()
        if (Tab.isWeb(url)) web.loadUrl(url)
    }

    private fun onCommitted(tab: Tab, url: String) {
        if (url == "about:blank" && tab.url.isNotBlank()) return
        tab.url = url
        tab.loading = true
        tab.progress = 0
        tab.stepping = 0
        tab.injected = false
        tab.pageBlocked = 0
        tab.blockedCount.set(0)
        tab.lastIcon = null
        if (!Tab.isWeb(url)) tab.favicon = null
        tab.canBack = tab.browser.canGoBack()
        tab.canForward = tab.browser.canGoForward()
        push(tab)
    }

    private fun push(tab: Tab) {
        app.chrome.emit(jsonOf("t" to "tab", "tab" to tab.describe()))
    }

    // ------------------------------------------------------------------ page lifecycle

    private inner class PageClient(private val tab: Tab) : WebViewClient() {

        override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
            val url = request.url
            val scheme = url.scheme?.lowercase()
            if (scheme == HOST_SCHEME) {
                handleHostMessage(tab, url.toString())
                return true
            }
            // No intent:, market: or other hand-offs to other apps.
            if (scheme != "http" && scheme != "https") return scheme != "about" && scheme != "blob" && scheme != "data"
            if (!request.isForMainFrame) return false
            val u = url.toString()
            val cleaned = if (app.has(Opt.CLEAN_LINKS)) Privacy.clean(u) else u
            val upgrade = app.has(Opt.HTTPS_UPGRADE) && scheme == "http" && !Privacy.isLocal(url.host)
            if (cleaned == u && !upgrade) return false
            view.post { app.openUrl(tab, cleaned) }
            return true
        }

        /** Runs on a worker thread: only thread-safe reads here. */
        override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse? {
            val url = request.url
            if (url.scheme == HOST_SCHEME) {
                main.post { handleHostMessage(tab, url.toString()) }
                return Privacy.emptyResponse()
            }
            if (request.isForMainFrame) return null
            val trackers = app.has(Opt.TRACKERS)
            val yt = app.has(Opt.YOUTUBE_ADS)
            if (!trackers && !yt) return null
            val hit = (trackers && Blocklist.isBlocked(url.host)) ||
                AdRules.matches(url.host, url.encodedPath, url.encodedQuery, yt, trackers)
            if (!hit) return null
            tab.blockedCount.incrementAndGet()
            if (blockedQueued.compareAndSet(false, true)) {
                main.postDelayed({ blockedQueued.set(false); app.pushBlocked(tab) }, 350L)
            }
            return if (AdRules.wantsJson(url.encodedPath)) Privacy.emptyJson() else Privacy.emptyResponse()
        }

        override fun onPageStarted(view: WebView, url: String?, favicon: Bitmap?) {
            if (url == null) return
            tab.epoch++
            tab.toolWanted = null      // a tool that was open on the old page is gone with it
            tab.picking = false
            onCommitted(tab, url)
            if (!docStart) injectNow(view)
        }

        override fun onPageCommitVisible(view: WebView, url: String?) {
            if (!docStart) injectNow(view)
        }

        override fun doUpdateVisitedHistory(view: WebView, url: String?, isReload: Boolean) {
            if (url != null) tab.url = url
            tab.canBack = view.canGoBack()
            tab.canForward = view.canGoForward()
            push(tab)
        }

        override fun onPageFinished(view: WebView, url: String?) {
            tab.loading = false
            tab.progress = 100
            tab.canBack = view.canGoBack()
            tab.canForward = view.canGoForward()
            push(tab)
            app.chrome.emit(jsonOf("t" to "progress", "id" to tab.id, "value" to 100, "done" to true))
            if (Tab.isWeb(tab.url)) {
                app.history.add(tab.url, tab.title)
                app.chrome.emit(jsonOf("t" to "history", "items" to JSONArray(app.history.all(300))))
            }
            if (!docStart) injectNow(view)
            app.applyPageZoom(tab.id)
        }

        override fun onReceivedError(view: WebView, request: WebResourceRequest, error: WebResourceError) {
            if (!request.isForMainFrame) return
            tab.loading = false
            val fallback = tab.httpFallback
            if (fallback != null && request.url.toString() == tab.url) {
                // The secure address failed (the site has no HTTPS): open the plain one.
                tab.httpFallback = null
                app.toast("No secure version of this site · opened over http")
                view.loadUrl(fallback)
                return
            }
            push(tab)
            app.toast("Can't open this page · ${tab.host().ifBlank { "the server did not answer" }}")
        }

        override fun onReceivedSslError(view: WebView, handler: SslErrorHandler, error: SslError) {
            handler.cancel()     // never "proceed anyway"
            tab.loading = false
            push(tab)
            app.toast("Connection is not private · ${Uri.parse(error.url ?: tab.url).host ?: ""}")
        }

        override fun onRenderProcessGone(view: WebView, detail: RenderProcessGoneDetail): Boolean {
            rebuild(tab)
            return true
        }
    }

    /** Titles, progress, icons, pop-ups, permissions, file upload and full-screen video. */
    private inner class PageChrome(private val tab: Tab) : WebChromeClient() {

        override fun onProgressChanged(view: WebView, newProgress: Int) {
            tab.progress = newProgress
            app.chrome.emit(jsonOf("t" to "progress", "id" to tab.id, "value" to newProgress))
        }

        override fun onReceivedTitle(view: WebView, title: String?) {
            tab.title = title ?: ""
            push(tab)
        }

        override fun onReceivedIcon(view: WebView, icon: Bitmap?) {
            if (icon == null) return
            iconPool.execute {
                val data = runCatching { Favicons.dataUri(icon) }.getOrNull() ?: return@execute
                main.post {
                    if (tab.browser === view && Tab.isWeb(tab.url) && data != tab.lastIcon) {
                        tab.lastIcon = data
                        tab.favicon = data
                        push(tab)
                    }
                }
            }
        }

        override fun onConsoleMessage(m: ConsoleMessage?): Boolean = true

        // Pop-ups open in a new tab, and only when the user caused them.
        override fun onCreateWindow(view: WebView, isDialog: Boolean, isUserGesture: Boolean, resultMsg: Message): Boolean {
            if (app.has(Opt.POPUPS) && !isUserGesture) return false
            val transport = resultMsg.obj as? WebView.WebViewTransport ?: return false
            val newTab = create()
            transport.webView = newTab.browser
            resultMsg.sendToTarget()
            app.chrome.emit(jsonOf("t" to "tab.new", "tab" to newTab.describe()))
            return true
        }

        override fun onCloseWindow(window: WebView) {
            close(tab.id)
        }

        override fun onJsBeforeUnload(view: WebView, url: String?, message: String?, result: JsResult): Boolean {
            result.confirm()     // never trap the user on a page
            return true
        }

        override fun onGeolocationPermissionsShowPrompt(origin: String?, callback: GeolocationPermissions.Callback) {
            callback.invoke(origin, false, false)
        }

        override fun onPermissionRequest(request: PermissionRequest) = app.onSitePermission(request)

        override fun onShowFileChooser(view: WebView, callback: ValueCallback<Array<Uri>>, params: FileChooserParams): Boolean =
            app.onFileChooser(callback, params)

        override fun onShowCustomView(view: View, callback: CustomViewCallback) = app.onCustomView(view, callback)

        override fun onHideCustomView() = app.onCustomViewHidden()
    }

    // ------------------------------------------------------------------ messages from pages

    private fun handleHostMessage(tab: Tab, location: String) {
        val uri = runCatching { Uri.parse(location) }.getOrNull() ?: return
        val query = uri.encodedQuery ?: ""
        val params = query.split("&").filter { it.isNotEmpty() }.associate {
            val i = it.indexOf('=')
            if (i < 0) decode(it) to "" else decode(it.substring(0, i)) to decode(it.substring(i + 1))
        }
        val mid = params["mid"]
        if (mid != null) {
            if (!seen.add("${tab.id}:${tab.epoch}:$mid")) return
            if (seen.size > 2000) seen.remove(seen.first())
        }
        when (uri.host.orEmpty().lowercase()) {
            "icon" -> Unit     // the WebView hands the page's icon to the tab itself
            "open" -> web(params["u"])?.let { app.openInNewTab(it) }
            "upgrade" -> web(params["u"])?.let { app.openUrl(tab, it) }
            "download" -> web(params["u"])?.let { app.downloads.start(it, params["name"]?.ifBlank { null }, originOf(tab.url)) }
            "blob" -> collectBlob(params["name"].orEmpty(), params["mime"].orEmpty(), params["of"]?.toIntOrNull() ?: 0,
                params["seq"]?.toIntOrNull() ?: -1, params["data"].orEmpty())
            "pick" -> {
                tab.picking = params["on"] == "1"
                if (!tab.picking) {
                    tab.toolWanted = null
                    app.chrome.emit(jsonOf("t" to "tool.end"))
                }
            }
            "tool" -> collectTool(tab, params["tool"].orEmpty(), params["run"].orEmpty(),
                params["of"]?.toIntOrNull() ?: 0, params["seq"]?.toIntOrNull() ?: -1, params["data"].orEmpty())
            "blocked" -> {
                val n = params["n"]?.toIntOrNull() ?: return
                tab.pageBlocked = n.coerceIn(0, 1_000_000)
                app.pushBlocked(tab)
            }
        }
    }

    /** Scheme and host of a page address: what a download started from that page may send as its referrer. */
    private fun originOf(url: String): String? = try {
        val u = Uri.parse(url)
        if (u.scheme.isNullOrBlank() || u.host.isNullOrBlank()) null else "${u.scheme}://${u.host}"
    } catch (_: Exception) {
        null
    }

    /** Page messages may only name web addresses; a page cannot make the app read local files. */
    private fun web(url: String?): String? =
        if (url != null && (url.startsWith("http://") || url.startsWith("https://"))) url else null

    private fun collectTool(tab: Tab, tool: String, run: String, of: Int, seq: Int, data: String) {
        if (tool !in TOOLS || tool != tab.toolWanted || of !in 1..400 || seq !in 0 until of) return
        val key = "${tab.id}:$tool:$run"
        if (toolParts.size > 16) toolParts.clear()
        if (seq == 0 || !toolParts.containsKey(key)) toolParts[key] = Parts(of)
        val parts = toolParts[key] ?: return
        if (parts.of != of || !parts.add(seq, data)) return
        toolParts.remove(key)
        tab.toolWanted = null
        tab.picking = false
        val json = try { JSONObject(parts.text()) } catch (_: Exception) { return }
        if (tool == "shot") app.capturePage(tab, json)
        else app.chrome.emit(jsonOf("t" to "tool.result", "tool" to tool, "data" to json))
    }

    private fun collectBlob(name: String, mime: String, of: Int, seq: Int, data: String) {
        if (name.isBlank() || of !in 1..200 || seq !in 0 until of) return
        val key = "$name:$of"
        if (blobParts.size > 8) blobParts.clear()
        if (seq == 0 || !blobParts.containsKey(key)) blobParts[key] = Parts(of)
        val parts = blobParts[key] ?: return
        if (parts.of != of || !parts.add(seq, data)) return
        blobParts.remove(key)
        try {
            app.downloads.writeBlob(name, mime, Base64.getDecoder().decode(parts.text()))
        } catch (_: Exception) {
            app.toast("The file could not be saved.")
        }
    }

    /** Percent-decoding that keeps "+", which is a normal character in the data a page sends. */
    private fun decode(s: String): String = try {
        URLDecoder.decode(s.replace("+", "%2B"), "UTF-8")
    } catch (_: Exception) {
        s
    }

    private companion object {
        const val HOST_SCHEME = "browser-host"
        const val MAX_PART_BYTES = 40 * 1024 * 1024
        val TOOLS = setOf("text", "shot", "color", "font", "element", "asset")
    }
}
