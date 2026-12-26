# Keep JavaScript interface methods callable by the 2027 Life OS WebView
-keepclassmembers class app.lifeos2027.mobile.bridge.WebViewBridge {
    @android.webkit.JavascriptInterface <methods>;
}
