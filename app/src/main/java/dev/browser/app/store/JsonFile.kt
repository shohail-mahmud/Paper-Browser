package dev.browser.app.store

import android.content.Context
import org.json.JSONObject
import java.io.File
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit

/**
 * A JSON file in the app's private storage. Writes are coalesced and atomic, so a crash cannot
 * leave half a file and a burst of changes costs one write.
 */
class JsonFile(context: Context, name: String) {
    private val path = File(context.filesDir, name)
    private var pending: JSONObject? = null
    private var dirty = false

    @Volatile
    private var scheduled = false

    @Synchronized
    fun load(): JSONObject {
        pending?.let { return it }
        val obj = try {
            if (path.exists()) JSONObject(path.readText()) else JSONObject()
        } catch (_: Exception) {
            JSONObject()
        }
        pending = obj
        return obj
    }

    /** Marks the data as changed. The file is rewritten shortly afterwards, and at the latest on [flush]. */
    @Synchronized
    fun save(obj: JSONObject) {
        pending = obj
        dirty = true
        if (!scheduled) {
            scheduled = true
            WRITER.schedule({
                synchronized(this) { scheduled = false }
                flush()
            }, 400, TimeUnit.MILLISECONDS)
        }
    }

    @Synchronized
    fun flush() {
        val obj = pending ?: return
        if (!dirty) return
        try {
            path.parentFile?.mkdirs()
            val tmp = File(path.path + ".tmp")
            tmp.writeText(obj.toString(2))
            if (!tmp.renameTo(path)) {
                path.delete()
                tmp.renameTo(path)
            }
            dirty = false
        } catch (_: Exception) {
            // Keep the data in memory; the next flush tries again.
        }
    }

    private companion object {
        val WRITER = Executors.newSingleThreadScheduledExecutor { runnable ->
            Thread(runnable, "browser-store").apply { isDaemon = true }
        }
    }
}
