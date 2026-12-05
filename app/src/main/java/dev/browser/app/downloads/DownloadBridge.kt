package dev.browser.app.downloads

import android.content.Intent
import android.net.Uri
import android.os.Build
import android.provider.DocumentsContract
import android.provider.MediaStore
import dev.browser.app.BrowserHost
import dev.browser.app.util.SaveFile
import dev.browser.app.util.jsonOf
import org.json.JSONArray
import org.json.JSONObject
import java.io.ByteArrayOutputStream

/**
 * The downloads as the browser's interface sees them: a list, a few actions and opening a
 * finished file. The transfers themselves are DownloadHub's job.
 */
class DownloadBridge(private val host: BrowserHost) {
    private val hub = DownloadHub

    fun init() {
        hub.init(host.activity)
        hub.listener = { event ->
            when (event) {
                is DlEvent.Done -> host.toast("Download complete · ${event.item.name} in ${event.item.savedWhere ?: "Downloads"}")
                is DlEvent.Failed -> host.toast("Download failed · ${event.item.name}")
            }
        }
        hub.onChanged = { publish() }
    }

    fun publish() {
        host.chrome.emit(jsonOf("t" to "downloads", "items" to JSONArray(describe())))
    }

    fun describe(): List<JSONObject> = hub.items.asReversed().map { d ->
        val status = when (d.state) {
            DlState.RUNNING, DlState.QUEUED -> "downloading"
            DlState.PAUSED -> "paused"
            DlState.DONE -> "done"
            DlState.FAILED -> "failed"
        }
        val size = if (d.total > 0) SaveFile.humanSize(d.total) else if (d.done > 0) SaveFile.humanSize(d.done) else ""
        val progress = if (d.total > 0) (d.done.toDouble() / d.total).coerceIn(0.0, 1.0) else 0.0
        jsonOf(
            "id" to d.id.toString(),
            "t" to d.name,
            "k" to (d.name.firstOrNull()?.uppercase() ?: "•"),
            "size" to size,
            "progress" to progress,
            "status" to status,
            "folder" to (d.savedWhere ?: "Downloads"),
            "error" to (d.error ?: ""),
            "speed" to if (d.speed > 0) SaveFile.humanSize(d.speed) + "/s" else "",
            "when" to ""
        )
    }

    /** Starts a download. With "Always ask where to save files" on, the user confirms first. */
    fun start(url: String, name: String?, referer: String? = null, mime: String? = null, size: Long = -1L) {
        if (!url.startsWith("http://") && !url.startsWith("https://")) {
            if (url.startsWith("data:")) host.toast("This file is too large to save.")
            return
        }
        val fileName = name?.takeIf { it.isNotBlank() }?.let { hub.cleanName(it) } ?: hub.guessName(url, null, mime)
        val begin = { enqueue(url, referer, fileName, mime, size) }
        if (host.settings.bool("downloads.ask")) {
            val site = try { Uri.parse(url).host ?: "" } catch (_: Exception) { "" }
            host.confirm("Download this file?", "$fileName\n$site", "Download", "Cancel", begin)
        } else {
            begin()
        }
    }

    private fun enqueue(url: String, referer: String?, name: String, mime: String?, size: Long) {
        val d = hub.enqueue(url, referer, name, mime, size)
        host.toast("Downloading · ${d.name}")
    }

    /** A file the page built in memory (a blob: link), sent in base64 pieces. */
    fun writeBlob(name: String, mime: String, bytes: ByteArray) {
        val saved = SaveFile.toDownloads(host.activity, name, mime.ifBlank { "application/octet-stream" }, bytes)
        if (saved == null) {
            host.toast("The file could not be saved.")
            return
        }
        hub.addSaved(name, mime, saved.first, saved.second, bytes.size.toLong())
        host.toast("Download complete · $name in ${saved.second}")
    }

    fun action(kind: String, id: String) {
        val d = hub.items.firstOrNull { it.id.toString() == id } ?: return
        when (kind) {
            "pause" -> hub.pause(d)
            "retry", "resume" -> hub.resume(d)
            "cancel" -> hub.cancel(d)
            "remove" -> hub.remove(d)
            "open" -> open(d)
        }
    }

    private fun open(d: DlItem) {
        val uri = d.savedUri?.let { hub.shareUri(it) } ?: return
        val intent = Intent(Intent.ACTION_VIEW)
            .setDataAndType(uri, hub.mimeOf(d))
            .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK)
        runCatching { host.activity.startActivity(intent) }
            .onFailure { host.toast("No app on this device can open this file.") }
    }

    /** Opens the phone's file browser at the Downloads folder, when it has one. */
    fun openFolder() {
        val ctx = host.activity
        val intent = Intent(Intent.ACTION_VIEW).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        if (Build.VERSION.SDK_INT >= 29) {
            intent.setDataAndType(MediaStore.Downloads.EXTERNAL_CONTENT_URI, DocumentsContract.Document.MIME_TYPE_DIR)
        } else {
            intent.setDataAndType(DocumentsContract.buildDocumentUri("com.android.externalstorage.documents", "primary:Download"), DocumentsContract.Document.MIME_TYPE_DIR)
        }
        runCatching { ctx.startActivity(intent) }
            .onFailure { host.toast("Files are saved in the Downloads folder.") }
    }

    /** Encodes a picture as PNG. */
    fun png(bitmap: android.graphics.Bitmap): ByteArray {
        val out = ByteArrayOutputStream()
        bitmap.compress(android.graphics.Bitmap.CompressFormat.PNG, 100, out)
        return out.toByteArray()
    }
}
