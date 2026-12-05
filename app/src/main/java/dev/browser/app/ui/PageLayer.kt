package dev.browser.app.ui

import android.content.Context
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Path
import android.graphics.Rect
import android.graphics.RectF
import android.graphics.Region
import android.os.Build
import android.view.MotionEvent
import android.widget.FrameLayout

/**
 * The layer that holds the page WebViews. It sits above the interface WebView, so anything the
 * interface floats over a page (a sheet, the tool chip, a toast, a dialog) is cut out of the
 * page here: the interface shows through the holes and gets the touches there. A sheet also
 * dims the page around it; the dim is drawn here, over the page only.
 */
class PageLayer(context: Context) : FrameLayout(context) {

    class Hole(val rect: Rect, val radius: Float)

    private val cut = Path()

    var holes: List<Hole> = emptyList()
        set(value) {
            if (field == value) return
            field = value
            cut.reset()
            for (h in value) cut.addRoundRect(RectF(h.rect), h.radius, h.radius, Path.Direction.CW)
            invalidate()
        }

    /** How dark the page is behind a sheet: 0 leaves it alone, 1 is black. */
    var dim: Float = 0f
        set(value) {
            val v = value.coerceIn(0f, 1f)
            if (field == v) return
            field = v
            invalidate()
        }

    override fun dispatchDraw(canvas: Canvas) {
        if (holes.isEmpty() && dim <= 0f) {
            super.dispatchDraw(canvas)
            return
        }
        canvas.save()
        if (holes.isNotEmpty()) {
            if (Build.VERSION.SDK_INT >= 26) {
                canvas.clipOutPath(cut)
            } else {
                @Suppress("DEPRECATION")
                canvas.clipPath(cut, Region.Op.DIFFERENCE)
            }
        }
        super.dispatchDraw(canvas)
        if (dim > 0f) canvas.drawColor(Color.argb((dim * 255f + 0.5f).toInt(), 0, 0, 0))
        canvas.restore()
    }

    override fun dispatchTouchEvent(event: MotionEvent): Boolean {
        val x = event.x.toInt()
        val y = event.y.toInt()
        if (holes.any { it.rect.contains(x, y) }) return false
        return super.dispatchTouchEvent(event)
    }
}
