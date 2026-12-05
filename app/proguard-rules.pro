# WebView and AndroidX ship their own consumer rules. Keep stack traces readable.
-keepattributes SourceFile,LineNumberTable

# OkHttp optional TLS providers (not present on Android): silence R8 missing-class warnings.
-dontwarn org.conscrypt.**
-dontwarn org.bouncycastle.**
-dontwarn org.openjsse.**

# The interface WebView calls these methods by name from JavaScript.
-keepclassmembers class * {
    @android.webkit.JavascriptInterface <methods>;
}
-keep class dev.browser.app.ui.ChromeHost$Bridge { *; }
