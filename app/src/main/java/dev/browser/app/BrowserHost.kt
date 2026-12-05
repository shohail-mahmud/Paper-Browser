package dev.browser.app

import android.app.Activity
import android.net.Uri
import android.view.View
import android.webkit.PermissionRequest
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import dev.browser.app.downloads.DownloadBridge
import dev.browser.app.engine.Tab
import dev.browser.app.store.History
import dev.browser.app.store.Settings
import dev.browser.app.ui.ChromeHost
import org.json.JSONObject

/**
 * What the engine, download and alarm code can ask of the browser. The activity implements this;
 * nothing in those layers touches the activity's own members directly.
 */
interface BrowserHost {
    val activity: Activity
    val chrome: ChromeHost
    val settings: Settings
    val history: History
    val downloads: DownloadBridge

    /** The tab the interface is showing, or 0 when an internal page is in front. */
    var activeId: Int

    /** A message from the interface (JSON text), answered with JSON. Runs on the interface's thread. */
    fun handle(raw: String): JSONObject

    /** Whether a protection switch is on right now. */
    fun has(opt: Opt): Boolean

    /** Tracking protection level for the page script: standard, strict or custom. */
    fun level(): String

    /** The settings the page script reads as `window.__browserConfig`. */
    fun pageStartConfig(): String

    fun openUrl(tab: Tab, url: String, upgrade: Boolean = false)

    fun openInNewTab(url: String)

    fun onDownloadRequested(tab: Tab, url: String, contentDisposition: String?, mime: String?, length: Long)

    fun toast(message: String)

    /** Asks the user a yes/no question in the interface. [onYes] runs on the main thread when they agree. */
    fun confirm(title: String, text: String, yes: String, no: String, onYes: () -> Unit)

    fun pushBlocked(tab: Tab)

    fun applyPageZoom(id: Int)

    /** Puts the pages back where the interface says the content area is. */
    fun relayout()

    fun capturePage(tab: Tab, info: JSONObject)

    fun onSitePermission(request: PermissionRequest)

    fun onFileChooser(callback: ValueCallback<Array<Uri>>, params: WebChromeClient.FileChooserParams): Boolean

    fun onCustomView(view: View, callback: WebChromeClient.CustomViewCallback)

    fun onCustomViewHidden()
}
