package dev.browser.app

import android.Manifest
import android.app.Activity
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Rect
import android.media.AudioAttributes
import android.media.MediaPlayer
import android.media.RingtoneManager
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.util.Log
import android.view.View
import android.view.ViewGroup
import android.view.MotionEvent
import android.webkit.PermissionRequest
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.widget.FrameLayout
import androidx.activity.ComponentActivity
import androidx.activity.OnBackPressedCallback
import androidx.activity.result.contract.ActivityResultContracts
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import dev.browser.app.alarms.AlarmScheduler
import dev.browser.app.downloads.DlPolicy
import dev.browser.app.downloads.DownloadBridge
import dev.browser.app.downloads.DownloadHub
import dev.browser.app.engine.Tab
import dev.browser.app.engine.TabManager
import dev.browser.app.search.SearchEngines
import dev.browser.app.search.Suggestions
import dev.browser.app.store.AlarmStore
import dev.browser.app.store.Bookmarks
import dev.browser.app.store.CalendarStore
import dev.browser.app.store.History
import dev.browser.app.store.JsonFile
import dev.browser.app.store.RecentSearches
import dev.browser.app.store.Settings
import dev.browser.app.ui.ChromeHost
import dev.browser.app.ui.PageLayer
import dev.browser.app.util.SaveFile
import dev.browser.app.util.arr
import dev.browser.app.util.bool
import dev.browser.app.util.int
import dev.browser.app.util.jsonOf
import dev.browser.app.util.obj
import dev.browser.app.util.objects
import dev.browser.app.util.str
import org.json.JSONArray
import org.json.JSONObject
import java.time.LocalDate
import java.time.LocalDateTime
import java.time.format.DateTimeFormatter
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import kotlin.math.roundToInt

/**
 * The one activity. It owns the interface WebView (ChromeHost), the pages (TabManager) and the
 * stores, and it is the BrowserHost the engine, download and alarm code talk to.
 *
 * Layers, bottom to top:
 *   chrome.browser  the interface: tabs, toolbar, side panel, popovers, internal pages
 *   pageLayer       the web pages, placed over the interface's content area; cut-outs let the
 *                   interface's popovers and dialogs show through
 *   fullLayer       full-screen video
 */
class MainActivity : ComponentActivity(), BrowserHost {

    private lateinit var root: FrameLayout
    private lateinit var pageLayer: PageLayer
    private lateinit var fullLayer: FrameLayout
    private lateinit var tabs: TabManager

    override lateinit var chrome: ChromeHost
    override lateinit var settings: Settings
    override lateinit var history: History
    override lateinit var downloads: DownloadBridge

    private lateinit var bookmarks: Bookmarks
    private lateinit var recent: RecentSearches
    private lateinit var calendar: CalendarStore
    private lateinit var alarms: AlarmStore
    private lateinit var session: JsonFile

    private val main = Handler(Looper.getMainLooper())

    override var activeId: Int = 0
    private var shownId: Int = -1
    private var contentRect = Rect()
    private var cssScale = 1f
    private var holes: List<PageLayer.Hole> = emptyList()
    private var overlaysOpen = false

    private var fileCallback: ValueCallback<Array<Uri>>? = null
    private var customView: View? = null
    private var customCallback: WebChromeClient.CustomViewCallback? = null

    private val asks = LinkedHashMap<String, () -> Unit>()
    private var askSeq = 0

    private var testing: String? = null
    private var ringPlayer: MediaPlayer? = null

    private val fileLauncher = registerForActivityResult(ActivityResultContracts.StartActivityForResult()) { result ->
        val cb = fileCallback ?: return@registerForActivityResult
        fileCallback = null
        cb.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(result.resultCode, result.data))
    }

    private val tick = object : Runnable {
        override fun run() {
            for (alarm in alarms.due()) onAlarmDue(alarm.str("id"))
            for (task in calendar.dueTasks()) {
                notifySchedule(task)
                calendar.markNotified(task.str("id"))
            }
            main.postDelayed(this, 1000L)
        }
    }

    // ------------------------------------------------------------------ lifecycle

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        instance = this
        settings = Settings.get(this)
        history = History(this)
        bookmarks = Bookmarks(this)
        recent = RecentSearches(this)
        calendar = CalendarStore(this)
        alarms = AlarmStore.get(this)
        session = JsonFile(this, "session.json")
        downloads = DownloadBridge(this).also { it.init() }

        root = FrameLayout(this)
        pageLayer = PageLayer(this)
        fullLayer = FrameLayout(this).apply {
            visibility = View.GONE
            setBackgroundColor(Color.BLACK)
        }
        tabs = TabManager(this, pageLayer)
        chrome = ChromeHost(this, this)
        root.addView(chrome.browser, FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT))
        root.addView(pageLayer, FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT))
        root.addView(fullLayer, FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT))
        setContentView(root)

        pageLayer.setOnTouchListener { _, event ->
            if (event.action == MotionEvent.ACTION_DOWN && overlaysOpen) dispatch(jsonOf("t" to "page.touch"))
            false
        }
        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() = onSystemBack()
        })

        applyInsets()
        applyOptions()
        Thread({ Blocklist.load(this) }, "blocklist").apply { isDaemon = true }.start()
        if (alarms.all().any { it.bool("on") }) ensureNotifications()
        AlarmScheduler.sync(this)
        handleIntent(intent)
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        handleIntent(intent)
    }

    private fun handleIntent(intent: Intent?) {
        intent ?: return
        val url = intent.data?.toString().orEmpty()
        if (intent.action == Intent.ACTION_VIEW && (url.startsWith("http://") || url.startsWith("https://"))) {
            chrome.emit(jsonOf("t" to "open", "url" to url))
        }
        intent.getStringExtra("alarm")?.let { onAlarmDue(it) }
        intent.removeExtra("alarm")
    }

    override fun onResume() {
        super.onResume()
        main.post(tick)
        AlarmScheduler.sync(this)
    }

    override fun onPause() {
        main.removeCallbacks(tick)
        super.onPause()
    }

    override fun onDestroy() {
        instance = null
        if (isFinishing && settings.bool("privacy.clearOnExit")) {
            tabs.clearSiteData()
            DownloadHub.wipeIfIdle()
        }
        stopAlarmSound()
        tabs.shutdown()
        settings.flush()
        history.flush()
        bookmarks.flush()
        recent.flush()
        calendar.flush()
        alarms.flush()
        session.flush()
        DownloadHub.listener = null
        DownloadHub.onChanged = null
        super.onDestroy()
    }

    // ------------------------------------------------------------------ messages from the interface

    /** Called on the interface WebView's own thread; the work happens on the main thread. */
    override fun handle(raw: String): JSONObject {
        val msg = try { JSONObject(raw) } catch (_: Exception) { return JSONObject() }
        return onMain { dispatch(msg) }
    }

    private fun <T> onMain(block: () -> T): T {
        if (Looper.myLooper() == Looper.getMainLooper()) return block()
        val latch = CountDownLatch(1)
        var out: T? = null
        main.post {
            try { out = block() } catch (e: Exception) { Log.e("Browser", "bridge", e) } finally { latch.countDown() }
        }
        latch.await(5, TimeUnit.SECONDS)
        @Suppress("UNCHECKED_CAST")
        return out as T
    }

    private fun dispatch(m: JSONObject): JSONObject {
        fun tabId() = m.int("id").takeIf { it != 0 } ?: activeId
        when (m.str("t")) {
            "ready" -> return boot()
            "ui.ready" -> chrome.ready()
            "nav" -> tabs.navigate(m.int("id"), m.str("url"), m.bool("upgrade"))
            "tab.new" -> return jsonOf("id" to tabs.create().id)
            "tab.close" -> { tabs.close(m.int("id")); relayout() }
            "back" -> tabs.back(tabId())
            "fwd" -> tabs.forward(tabId())
            "reload" -> tabs.reload(tabId())
            "stop" -> tabs.stop(tabId())
            "focus" -> chrome.focus()
            "focus.page" -> tabs.get(activeId)?.browser?.requestFocus()
            "suggest" -> Suggestions.fetch(this, m.str("q"), m.str("engine"))
            "search.recent" -> {
                if (m.bool("remove")) recent.remove(m.str("q")) else recent.add(m.str("q"))
            }
            "bookmarks.toggle" -> return jsonOf("saved" to bookmarks.toggle(m.str("url"), m.str("title")))
            "bookmarks.remove" -> bookmarks.remove(m.str("url"))
            "history.clear" -> history.clear()
            "history.sync" -> return jsonOf("t" to "history.sync", "items" to JSONArray(history.all(300)))
            "history.remove" -> history.remove(m.str("url"))
            "site.clear" -> tabs.clearSiteData()
            "session.save" -> session.save(jsonOf("tabs" to m.arr("tabs"), "active" to m.int("active")))
            "settings.set" -> { settings.set(m.str("key"), m.get("value")); applyOptions() }
            "settings.reset" -> {
                val keys = m.arr("keys").let { a -> (0 until a.length()).map { a.optString(it) } }
                settings.reset(keys)
                applyOptions()
            }
            "download.start" -> downloads.start(m.str("url"), m.str("name"), originOfActive())
            "download.openFolder" -> downloads.openFolder()
            "download.cancel", "download.retry", "download.remove", "download.pause", "download.resume", "download.open" ->
                downloads.action(m.str("t").substringAfter('.'), m.str("id"))
            "tool.run" -> {
                val id = activeId
                if (id == 0) toast("Open a web page to use the tools.") else tabs.runTool(id, m.str("tool"))
            }
            "tool.cancel" -> {
                val id = m.int("id").takeIf { it != 0 } ?: activeId
                if (id != 0) {
                    tabs.cancelTool(id)
                    chrome.emit(jsonOf("t" to "tool.end"))
                }
            }
            "task.add" -> { calendar.addTask(m.str("date"), m.str("title"), m.str("time")); emitTasks() }
            "task.toggle" -> { calendar.toggleTask(m.str("id")); emitTasks() }
            "task.clearDone" -> {
                val n = calendar.clearDone()
                emitTasks()
                return jsonOf("removed" to n)
            }
            "alarm.add" -> {
                alarms.add(m.str("time").ifBlank { "10:00" }, m.str("label"))
                emitAlarms()
                AlarmScheduler.sync(this)
                ensureNotifications()
            }
            "alarm.toggle" -> { alarms.toggle(m.str("id")); emitAlarms(); AlarmScheduler.sync(this) }
            "alarm.test" -> {
                val a = alarms.byId(m.str("id")) ?: return JSONObject()
                testing = m.str("id")
                chrome.emit(jsonOf("t" to "alarm.ring", "alarm" to a))
                playAlarmSound()
            }
            "alarm.dismiss" -> {
                val id = m.str("id")
                stopAlarmSound()
                if (testing == id) testing = null else { alarms.dismiss(id); emitAlarms(); AlarmScheduler.sync(this) }
            }
            "alarm.snooze" -> {
                val id = m.str("id")
                stopAlarmSound()
                if (testing == id) {
                    testing = null
                } else {
                    alarms.snooze(id, settings.int("alarms.snooze").coerceIn(1, 60))
                    emitAlarms()
                    AlarmScheduler.sync(this)
                }
            }
            "data.ics" -> return jsonOf("ics" to calendar.ics())
            "data.saveIcs" -> saveText("calendar.ics", "text/calendar", m.str("ics"))
            "data.saveText" -> saveText(m.str("name").ifBlank { "page.md" }, "text/markdown", m.str("text"))
            "clipboard" -> {
                runCatching { getSystemService(ClipboardManager::class.java).setPrimaryClip(ClipData.newPlainText("text", m.str("text"))) }
                return jsonOf("ok" to true)
            }
            "ask.reply" -> {
                val action = asks.remove(m.str("id"))
                if (m.bool("ok")) action?.invoke()
            }
            "layout" -> applyLayout(m)
            "log" -> Log.println(if (m.str("level") == "error") Log.ERROR else Log.DEBUG, "BrowserUI", m.str("msg"))
            "window.close", "window.min", "window.max", "window.drag", "window.resize", "window" -> Unit
            else -> Unit
        }
        return JSONObject()
    }

    private fun boot(): JSONObject {
        val missed = alarms.missed()
        if (missed.isNotEmpty()) alarms.acknowledge(missed)
        return jsonOf(
            "engines" to JSONArray(SearchEngines.describe()),
            "recentSearches" to JSONArray(recent.all()),
            "recentSites" to JSONArray(history.recentSites()),
            "bookmarks" to JSONArray(bookmarks.all()),
            "history" to JSONArray(history.all(300)),
            "downloads" to JSONArray(downloads.describe()),
            "tasks" to calendar.all(),
            "alarms" to JSONArray(alarms.all()),
            "missed" to JSONArray(missed),
            "folders" to JSONArray(listOf("Downloads")),
            "today" to LocalDate.now().toString(),
            "defaults" to settings.all(),
            "session" to session.load(),
            "version" to BuildConfig.VERSION_NAME,
            "platform" to "Android ${Build.VERSION.RELEASE}",
            "engine" to "Android System WebView",
            "frameless" to false,
            "maximized" to false,
            "touch" to true
        )
    }

    private fun saveText(name: String, mime: String, text: String) {
        val saved = SaveFile.toDownloads(this, name, mime, text.toByteArray(Charsets.UTF_8))
        toast(if (saved != null) "Saved ${DownloadHub.cleanName(name)} in ${saved.second}" else "The file could not be saved.")
    }

    private fun emitTasks() = chrome.emit(jsonOf("t" to "tasks", "tasks" to calendar.all()))

    private fun emitAlarms() = chrome.emit(jsonOf("t" to "alarms", "items" to JSONArray(alarms.all())))

    private fun originOfActive(): String? {
        val url = tabs.get(activeId)?.url ?: return null
        return try {
            val u = Uri.parse(url)
            if (u.scheme.isNullOrBlank() || u.host.isNullOrBlank()) null else "${u.scheme}://${u.host}"
        } catch (_: Exception) {
            null
        }
    }

    // ------------------------------------------------------------------ BrowserHost

    override val activity: Activity get() = this

    override fun has(opt: Opt): Boolean = when (opt) {
        Opt.TRACKERS, Opt.YOUTUBE_ADS, Opt.AD_COSMETIC, Opt.COOKIE_BANNERS, Opt.POPUPS, Opt.AUTOPLAY,
        Opt.CLEAN_LINKS, Opt.REFERRER, Opt.COMMON_IDENTITY, Opt.LOCATION, Opt.FORMS -> true
        Opt.GPC -> settings.bool("privacy.gpc")
        Opt.HTTPS_UPGRADE -> settings.bool("privacy.httpsOnly")
        // Strict adds third-party cookie blocking and fingerprint protection; Custom leaves cookies alone.
        Opt.THIRD_PARTY_COOKIES, Opt.FINGERPRINT, Opt.WEBRTC -> level() == "strict"
        Opt.ASK_DOWNLOAD -> settings.bool("downloads.ask")
        Opt.WIPE_EXIT -> settings.bool("privacy.clearOnExit")
        Opt.SAFE_BROWSING, Opt.LITE -> false
    }

    override fun level(): String = when (settings.str("privacy.etp")) {
        "strict" -> "strict"
        "custom" -> "custom"
        else -> "standard"
    }

    override fun pageStartConfig(): String = jsonOf(
        "gpc" to has(Opt.GPC),
        "httpsOnly" to has(Opt.HTTPS_UPGRADE),
        "level" to level(),
        "downloadExtensions" to JSONArray(DOWNLOAD_EXTENSIONS)
    ).toString()

    override fun openUrl(tab: Tab, url: String, upgrade: Boolean) {
        var target = url
        if (upgrade && url.startsWith("http://") && !Privacy.isLocal(Uri.parse(url).host)) {
            // HTTPS-Only: try the secure address; the page client falls back to the plain one if there is none.
            tab.httpFallback = url
            target = "https://" + url.removePrefix("http://")
        } else {
            tab.httpFallback = null
        }
        val headers = if (has(Opt.GPC)) Privacy.HEADERS else emptyMap()
        tab.browser.loadUrl(target, headers)
    }

    override fun openInNewTab(url: String) = chrome.emit(jsonOf("t" to "open", "url" to url))

    override fun onDownloadRequested(tab: Tab, url: String, contentDisposition: String?, mime: String?, length: Long) {
        val origin = try {
            val u = Uri.parse(tab.url)
            if (u.scheme.isNullOrBlank() || u.host.isNullOrBlank()) null else "${u.scheme}://${u.host}"
        } catch (_: Exception) {
            null
        }
        downloads.start(url, DownloadHub.guessName(url, contentDisposition, mime), origin, mime, length)
    }

    override fun toast(message: String) = chrome.emit(jsonOf("t" to "toast", "msg" to message))

    override fun confirm(title: String, text: String, yes: String, no: String, onYes: () -> Unit) {
        val id = "q${++askSeq}"
        asks[id] = onYes
        if (asks.size > 8) asks.remove(asks.keys.first())
        chrome.emit(jsonOf("t" to "ask", "id" to id, "title" to title, "text" to text, "yes" to yes, "no" to no))
    }

    override fun pushBlocked(tab: Tab) =
        chrome.emit(jsonOf("t" to "blocked", "id" to tab.id, "count" to tab.blocked()))

    override fun applyPageZoom(id: Int) = tabs.setZoom(id, settings.int("a11y.zoom").coerceIn(50, 200))

    override fun relayout() {
        val lp = pageLayer.layoutParams as FrameLayout.LayoutParams
        val id = activeId
        if (id == 0 || contentRect.isEmpty || tabs.get(id) == null) {
            pageLayer.visibility = View.GONE
            for (t in tabs.all()) t.holder.visibility = View.GONE
            shownId = 0
            return
        }
        lp.leftMargin = contentRect.left
        lp.topMargin = contentRect.top
        lp.width = contentRect.width()
        lp.height = contentRect.height()
        pageLayer.layoutParams = lp
        pageLayer.visibility = View.VISIBLE
        pageLayer.holes = holes
        for (t in tabs.all()) {
            val on = t.id == id
            t.holder.visibility = if (on) View.VISIBLE else View.GONE
            if (on && shownId != id) {
                shownId = id
                t.browser.requestFocus()
            }
        }
    }

    private fun applyLayout(m: JSONObject) {
        val r = m.obj("rect")
        val scale = m.optDouble("dpr", resources.displayMetrics.density.toDouble()).toFloat().coerceIn(0.5f, 6f)
        cssScale = scale
        contentRect = if (r == null) Rect() else Rect(
            (r.optDouble("x") * scale).roundToInt(),
            (r.optDouble("y") * scale).roundToInt(),
            ((r.optDouble("x") + r.optDouble("w")) * scale).roundToInt(),
            ((r.optDouble("y") + r.optDouble("h")) * scale).roundToInt()
        )
        val list = ArrayList<PageLayer.Hole>()
        for (h in m.arr("holes").objects()) {
            val left = (h.optDouble("x") * scale).roundToInt() - contentRect.left
            val top = (h.optDouble("y") * scale).roundToInt() - contentRect.top
            val right = ((h.optDouble("x") + h.optDouble("w")) * scale).roundToInt() - contentRect.left
            val bottom = ((h.optDouble("y") + h.optDouble("h")) * scale).roundToInt() - contentRect.top
            val radius = (h.optDouble("r") * scale).toFloat()
            if (right - left > 2 && bottom - top > 2) list += PageLayer.Hole(Rect(left, top, right, bottom), radius)
        }
        holes = list
        pageLayer.dim = m.optDouble("dim", 0.0).toFloat()
        overlaysOpen = list.isNotEmpty() || m.bool("overlay")
        activeId = m.int("id")
        relayout()
    }

    /** Full Page Screenshot: the page is laid out at its full height, drawn into a picture and saved as PNG. */
    override fun capturePage(tab: Tab, info: JSONObject) {
        val web = tab.browser
        val w = web.width
        val oldH = web.height
        if (w <= 0 || oldH <= 0) {
            toast("The page is not ready to be captured.")
            return
        }
        val contentH = (web.contentHeight * web.scale).toInt()
        val targetH = if (contentH > oldH) minOf(contentH, MAX_CAPTURE_HEIGHT) else oldH
        val scrollY = web.scrollY
        val bitmap = try {
            Bitmap.createBitmap(w, targetH, Bitmap.Config.ARGB_8888)
        } catch (_: OutOfMemoryError) {
            toast("This page is too large to capture.")
            return
        }
        try {
            if (targetH != oldH) {
                web.measure(View.MeasureSpec.makeMeasureSpec(w, View.MeasureSpec.EXACTLY), View.MeasureSpec.makeMeasureSpec(targetH, View.MeasureSpec.EXACTLY))
                web.layout(0, 0, w, targetH)
            }
            web.draw(Canvas(bitmap))
        } catch (e: Exception) {
            Log.e("Browser", "capture", e)
            bitmap.recycle()
            toast("The page could not be captured.")
            return
        } finally {
            if (targetH != oldH) {
                web.measure(View.MeasureSpec.makeMeasureSpec(w, View.MeasureSpec.EXACTLY), View.MeasureSpec.makeMeasureSpec(oldH, View.MeasureSpec.EXACTLY))
                web.layout(0, 0, w, oldH)
                web.scrollTo(0, scrollY)
                web.requestLayout()
            }
        }
        val name = "screenshot-${LocalDateTime.now().format(STAMP)}.png"
        val where = try {
            SaveFile.toPictures(this, name, downloads.png(bitmap))
        } finally {
            bitmap.recycle()
        }
        if (where == null) {
            toast("The screenshot could not be saved.")
            return
        }
        chrome.emit(jsonOf("t" to "tool.result", "tool" to "shot", "data" to jsonOf("name" to name, "where" to where, "w" to w, "h" to targetH)))
        toast("Screenshot saved · $name in $where")
    }

    /** Sites get no device permissions: no camera, no microphone, no location. */
    override fun onSitePermission(request: PermissionRequest) {
        val wanted = request.resources.orEmpty()
        request.deny()
        if (wanted.any { it == PermissionRequest.RESOURCE_VIDEO_CAPTURE || it == PermissionRequest.RESOURCE_AUDIO_CAPTURE }) {
            toast("This site asked for the camera or microphone · not allowed")
        }
    }

    override fun onFileChooser(callback: ValueCallback<Array<Uri>>, params: WebChromeClient.FileChooserParams): Boolean {
        fileCallback?.onReceiveValue(null)
        fileCallback = callback
        return try {
            fileLauncher.launch(params.createIntent())
            true
        } catch (_: Exception) {
            fileCallback = null
            false
        }
    }

    override fun onCustomView(view: View, callback: WebChromeClient.CustomViewCallback) {
        if (customView != null) {
            callback.onCustomViewHidden()
            return
        }
        customView = view
        customCallback = callback
        fullLayer.addView(view, FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT))
        fullLayer.visibility = View.VISIBLE
        applyFullscreen()
    }

    override fun onCustomViewHidden() {
        val view = customView ?: return
        fullLayer.removeView(view)
        fullLayer.visibility = View.GONE
        customView = null
        customCallback?.onCustomViewHidden()
        customCallback = null
        applyFullscreen()
    }

    // ------------------------------------------------------------------ settings that reach the system

    private fun applyOptions() {
        tabs.applyPrivacy()
        DownloadHub.policy = DlPolicy(Privacy.userAgent(this), has(Opt.GPC), has(Opt.HTTPS_UPGRADE))
        applyPageZoom(activeId)
        applyFullscreen()
        AlarmScheduler.sync(this)
    }

    private fun applyInsets() {
        ViewCompat.setOnApplyWindowInsetsListener(root) { v, insets ->
            val bars = insets.getInsets(WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout())
            val edge = settings.bool("appearance.fullscreen") || customView != null
            v.setPadding(bars.left, if (edge) 0 else bars.top, bars.right, if (edge) 0 else bars.bottom)
            insets
        }
        applyFullscreen()
    }

    private fun applyFullscreen() {
        val controller = WindowInsetsControllerCompat(window, root)
        val edge = settings.bool("appearance.fullscreen") || customView != null
        if (edge) {
            controller.systemBarsBehavior = WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
            controller.hide(WindowInsetsCompat.Type.systemBars())
        } else {
            controller.show(WindowInsetsCompat.Type.systemBars())
        }
        ViewCompat.requestApplyInsets(root)
    }

    private fun ensureNotifications() {
        if (Build.VERSION.SDK_INT >= 33 &&
            checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED
        ) {
            runCatching { requestPermissions(arrayOf(Manifest.permission.POST_NOTIFICATIONS), 1) }
        }
    }

    // ------------------------------------------------------------------ alarms

    /** An alarm's time has come (found by the app's own check, or by the system). */
    fun onAlarmDue(id: String) {
        val alarm = alarms.byId(id) ?: return
        if (!alarm.bool("on") || alarms.due().none { it.str("id") == id }) return
        alarms.markRung(id)
        chrome.emit(jsonOf("t" to "alarm.ring", "alarm" to alarm))
        emitAlarms()
        playAlarmSound()
        // Push a system notification even while the app is open (offline, local only).
        AlarmScheduler.notify(this, alarm.str("label"), alarm.str("time"), id, settings.str("alarms.sound") == "default")
        AlarmScheduler.sync(this)
    }

    /** Push a system notification for a calendar schedule (task with a time). Offline, local only. */
    private fun notifySchedule(task: JSONObject) {
        val title = task.str("title").ifBlank { "Schedule" }
        val time = task.str("time").ifBlank { "Now" }
        val id = task.str("id")
        AlarmScheduler.notify(this, title, " · ", id, true, 4302)
    }

    /** An alarm was snoozed or dismissed from the notification. */
    fun onAlarmStateChanged() {
        stopAlarmSound()
        emitAlarms()
    }

    private fun playAlarmSound() {
        stopAlarmSound()
        if (settings.str("alarms.sound") != "default") return
        runCatching {
            val uri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM)
                ?: RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION) ?: return
            ringPlayer = MediaPlayer().apply {
                setDataSource(this@MainActivity, uri)
                setAudioAttributes(
                    AudioAttributes.Builder()
                        .setUsage(AudioAttributes.USAGE_ALARM)
                        .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                        .build()
                )
                isLooping = true
                prepare()
                start()
            }
        }
        main.postDelayed(stopSound, 120_000L)
    }

    private fun stopAlarmSound() {
        main.removeCallbacks(stopSound)
        runCatching { ringPlayer?.stop(); ringPlayer?.release() }
        ringPlayer = null
    }

    private val stopSound = Runnable { stopAlarmSound() }

    // ------------------------------------------------------------------ the Back button

    private fun onSystemBack() {
        if (customView != null) {
            onCustomViewHidden()
            return
        }
        if (dispatch(jsonOf("t" to "back.pressed")).bool("handled")) return
        val id = activeId
        if (id != 0 && tabs.get(id)?.picking == true) {
            tabs.cancelTool(id)
            chrome.emit(jsonOf("t" to "tool.end"))
            return
        }
        if (dispatch(jsonOf("t" to "back")).bool("handled")) return
        moveTaskToBack(true)
    }

    companion object {
        @Volatile
        var instance: MainActivity? = null

        private const val MAX_CAPTURE_HEIGHT = 16000
        private val STAMP = DateTimeFormatter.ofPattern("yyyyMMdd-HHmmss")

        /** Links with these endings are downloads even when the page does not say so. */
        private val DOWNLOAD_EXTENSIONS = listOf(
            "zip", "rar", "7z", "tar", "gz", "bz2", "xz", "tgz", "iso", "dmg", "exe", "msi", "deb", "rpm",
            "apk", "jar", "mp3", "mp4", "m4a", "m4v", "mkv", "avi", "mov", "wav", "flac", "ogg", "opus",
            "epub", "docx", "doc", "xlsx", "xls", "pptx", "ppt", "odt", "ods", "csv", "rtf", "torrent"
        )
    }
}
