package dev.browser.app.engine

import android.graphics.Bitmap
import android.util.Base64
import java.io.ByteArrayOutputStream

/** Page icons as small PNG data addresses, which is what the tab strip shows. */
object Favicons {
    private const val SIZE = 32

    fun dataUri(icon: Bitmap): String {
        val small = if (icon.width > SIZE || icon.height > SIZE) {
            val scale = SIZE.toFloat() / maxOf(icon.width, icon.height)
            Bitmap.createScaledBitmap(icon, (icon.width * scale).toInt().coerceAtLeast(1), (icon.height * scale).toInt().coerceAtLeast(1), true)
        } else {
            icon
        }
        val out = ByteArrayOutputStream()
        small.compress(Bitmap.CompressFormat.PNG, 100, out)
        return "data:image/png;base64," + Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP)
    }
}
