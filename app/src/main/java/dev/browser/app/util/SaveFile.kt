package dev.browser.app.util

import android.content.ContentValues
import android.content.Context
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.provider.MediaStore
import androidx.annotation.RequiresApi
import androidx.core.content.ContextCompat
import dev.browser.app.downloads.DownloadHub
import java.io.File

/** Writes a file the user asked for (an export, a screenshot) into the phone's public folders. */
object SaveFile {

    /** Saves into Downloads. Returns the address of the file and the folder name, or null when it failed. */
    @Suppress("DEPRECATION")
    fun toDownloads(ctx: Context, name: String, mime: String, bytes: ByteArray): Pair<String, String>? {
        if (Build.VERSION.SDK_INT >= 29) return runCatching { Api29.downloads(ctx, DownloadHub.cleanName(name), mime, bytes) }.getOrNull()
        val publicOk = ContextCompat.checkSelfPermission(ctx, android.Manifest.permission.WRITE_EXTERNAL_STORAGE) ==
            android.content.pm.PackageManager.PERMISSION_GRANTED
        val dir = if (publicOk) Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS)
        else File(ctx.getExternalFilesDir(null) ?: ctx.filesDir, "Download")
        return runCatching {
            dir.mkdirs()
            val dest = unique(dir, DownloadHub.cleanName(name))
            dest.writeBytes(bytes)
            Uri.fromFile(dest).toString() to (if (publicOk) "Downloads" else "the app folder")
        }.getOrNull()
    }

    /** Saves a picture into Pictures/Browser. Returns where it went, or null when it failed. */
    fun toPictures(ctx: Context, name: String, bytes: ByteArray): String? {
        if (Build.VERSION.SDK_INT >= 29) return runCatching { Api29.pictures(ctx, DownloadHub.cleanName(name), bytes) }.getOrNull()
        @Suppress("DEPRECATION")
        val dir = File(Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_PICTURES), "Paper")
        return runCatching {
            dir.mkdirs()
            val dest = unique(dir, DownloadHub.cleanName(name))
            dest.writeBytes(bytes)
            "Pictures/Browser"
        }.getOrNull()
    }

    private fun unique(dir: File, name: String): File {
        var f = File(dir, name)
        if (!f.exists()) return f
        val base = name.substringBeforeLast('.', name)
        val ext = name.substringAfterLast('.', "")
        var i = 1
        while (f.exists()) {
            f = File(dir, if (ext.isEmpty()) "$base ($i)" else "$base ($i).$ext")
            i++
        }
        return f
    }

    fun humanSize(bytes: Long): String {
        val units = listOf("B", "KB", "MB", "GB", "TB")
        var value = bytes.toDouble()
        var unit = 0
        while (value >= 1024 && unit < units.lastIndex) {
            value /= 1024
            unit++
        }
        return if (unit == 0) "$bytes B" else String.format("%.1f %s", value, units[unit])
    }

    /** The part of the code that names MediaStore collections that only exist from Android 10 on. */
    @RequiresApi(29)
    private object Api29 {
        fun downloads(ctx: Context, name: String, mime: String, bytes: ByteArray): Pair<String, String> {
            val cr = ctx.contentResolver
            val v = ContentValues().apply {
                put(MediaStore.Downloads.DISPLAY_NAME, name)
                put(MediaStore.Downloads.MIME_TYPE, mime)
                put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS)
                put(MediaStore.Downloads.IS_PENDING, 1)
            }
            val uri = cr.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, v) ?: error("no address")
            try {
                (cr.openOutputStream(uri) ?: error("cannot write")).use { it.write(bytes) }
                v.clear()
                v.put(MediaStore.Downloads.IS_PENDING, 0)
                cr.update(uri, v, null, null)
            } catch (e: Exception) {
                runCatching { cr.delete(uri, null, null) }
                throw e
            }
            return uri.toString() to "Downloads"
        }

        fun pictures(ctx: Context, name: String, bytes: ByteArray): String {
            val cr = ctx.contentResolver
            val v = ContentValues().apply {
                put(MediaStore.Images.Media.DISPLAY_NAME, name)
                put(MediaStore.Images.Media.MIME_TYPE, "image/png")
                put(MediaStore.Images.Media.RELATIVE_PATH, Environment.DIRECTORY_PICTURES + "/Browser")
                put(MediaStore.Images.Media.IS_PENDING, 1)
            }
            val uri = cr.insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, v) ?: error("no address")
            try {
                (cr.openOutputStream(uri) ?: error("cannot write")).use { it.write(bytes) }
                v.clear()
                v.put(MediaStore.Images.Media.IS_PENDING, 0)
                cr.update(uri, v, null, null)
            } catch (e: Exception) {
                runCatching { cr.delete(uri, null, null) }
                throw e
            }
            return "Pictures/Browser"
        }
    }
}
