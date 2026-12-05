package dev.browser.app.ui

import android.annotation.SuppressLint
import android.content.Context
import android.graphics.Color
import android.os.Handler
import android.os.Looper
import android.util.Log
import android.view.View
import android.webkit.ConsoleMessage
import android.webkit.JavascriptInterface
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebView
import android.webkit.WebViewClient
import dev.browser.app.BrowserHost
import dev.browser.app.util.Js
import org.json.JSONObject

/**
 * The app's own interface: tabs, toolbar, side panel, popovers and internal pages. It is one
 * WebView that loads assets/chrome.
 *
 * The page calls `window.browserBridge.send(json)` and gets a JSON answer back. The app pushes
 * updates with `window.__hostEvent(json)`.
 */
class ChromeHost(private val host: BrowserHost, context: Context) {
    val browser = WebView(context)
    private var ready = false
    private val queued = ArrayDeque<JSONObject>()
    private val main = Handler(Looper.getMainLooper())

    init {
        configure()
    }

    /** Pages of the interface run JavaScript; nothing else on the file system is reachable from it. */
    @SuppressLint("SetJavaScriptEnabled")
    private fun configure() {
        browser.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            // The interface is local: assets only, nothing else on the file system.
            allowFileAccess = false
            allowContentAccess = false
            setSupportZoom(false)
            builtInZoomControls = false
            displayZoomControls = false
            textZoom = 100
            defaultTextEncodingName = "utf-8"
        }
        browser.setBackgroundColor(Color.parseColor("#0d0d0c"))
        browser.isVerticalScrollBarEnabled = false
        browser.isHorizontalScrollBarEnabled = false
        browser.overScrollMode = View.OVER_SCROLL_NEVER
        browser.webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
                val url = request.url.toString()
                if (url.startsWith(UI_PREFIX)) return false
                // The interface never navigates: a web link opens as a page. Nothing else is opened at all.
                if (url.startsWith("http://") || url.startsWith("https://")) host.openInNewTab(url)
                return true
            }
        }
        browser.webChromeClient = object : WebChromeClient() {
            override fun onConsoleMessage(m: ConsoleMessage?): Boolean = true
        }
        browser.addJavascriptInterface(Bridge(), "browserBridge")
        browser.loadUrl(UI_PREFIX + "index.html")
    }

    /** The bridge the interface calls. Its methods run on the WebView's own thread, not the main thread. */
    private inner class Bridge {
        @JavascriptInterface
        fun send(raw: String): String = try {
            host.handle(raw).toString()
        } catch (e: Exception) {
            Log.e("Browser", "bridge: $raw", e)
            JSONObject().put("error", e.toString()).toString()
        }
    }

    /** The interface has drawn itself and installed its event listener: queued events go out now. */
    fun ready() {
        if (ready) return
        ready = true
        while (queued.isNotEmpty()) sendNow(queued.removeFirst())
    }

    /** Sends an event to the interface. Safe to call from any thread. */
    fun emit(event: JSONObject) {
        main.post {
            if (!ready) {
                queued.addLast(event)
                return@post
            }
            sendNow(event)
        }
    }

    private fun sendNow(event: JSONObject) {
        browser.evaluateJavascript(Js.call("window.__hostEvent&&window.__hostEvent", event), null)
    }

    fun focus() {
        main.post { browser.requestFocus() }
    }

    private companion object {
        const val UI_PREFIX = "file:///android_asset/chrome/"
    }
}
