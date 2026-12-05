package dev.browser.app.util

import org.json.JSONArray
import org.json.JSONObject

/** Small helpers so the rest of the code does not repeat null checks. */

fun JSONObject.str(key: String, def: String = ""): String =
    if (has(key) && !isNull(key)) getString(key) else def

fun JSONObject.int(key: String, def: Int = 0): Int =
    if (has(key) && !isNull(key)) getInt(key) else def

fun JSONObject.long(key: String, def: Long = 0L): Long =
    if (has(key) && !isNull(key)) getLong(key) else def

fun JSONObject.bool(key: String, def: Boolean = false): Boolean =
    if (has(key) && !isNull(key)) getBoolean(key) else def

fun JSONObject.obj(key: String): JSONObject? = optJSONObject(key)

fun JSONObject.arr(key: String): JSONArray = optJSONArray(key) ?: JSONArray()

fun JSONArray.objects(): List<JSONObject> = (0 until length()).mapNotNull { optJSONObject(it) }

fun jsonOf(vararg pairs: Pair<String, Any?>): JSONObject {
    val o = JSONObject()
    for ((k, v) in pairs) if (v != null) o.put(k, v) else o.put(k, JSONObject.NULL)
    return o
}
