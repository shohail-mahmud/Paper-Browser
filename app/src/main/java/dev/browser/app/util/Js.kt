package dev.browser.app.util

import org.json.JSONObject

/** Turns a value into a JavaScript literal that is safe to pass to WebView.evaluateJavascript(). */
object Js {
    fun quote(value: String): String =
        JSONObject.quote(value)
            .replace("\u2028", "\\u2028")
            .replace("\u2029", "\\u2029")

    fun call(function: String, json: JSONObject): String = "$function(${quote(json.toString())})"
}
