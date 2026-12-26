package app.lifeos2027.mobile.bridge

import android.content.Context
import android.os.Build
import android.webkit.JavascriptInterface
import app.lifeos2027.mobile.widget.data.WidgetSnapshotStore
import app.lifeos2027.mobile.widget.work.WidgetUpdater
import org.json.JSONObject

/**
 * Exposed to the 2027 Life OS WebView as `window.AndroidWidgetBridge`.
 * Never receives or stores SECRET_SYNC_KEY or Google Apps Script URLs.
 */
class WebViewBridge(private val context: Context) {

    @JavascriptInterface
    fun saveSnapshot(json: String): Boolean {
        val ok = WidgetSnapshotStore.saveSnapshotJson(context, json)
        if (ok) {
            WidgetUpdater.refreshAllAsync(context)
        }
        return ok
    }

    @JavascriptInterface
    fun consumePendingActions(): String {
        return WidgetSnapshotStore.consumePendingActionsJson(context)
    }

    @JavascriptInterface
    fun requestWidgetRefresh() {
        WidgetUpdater.refreshAllAsync(context)
    }

    @JavascriptInterface
    fun getWidgetTheme(): String {
        return WidgetSnapshotStore.getWidgetTheme(context)
    }

    @JavascriptInterface
    fun getPlatformInfo(): String {
        return JSONObject()
            .put("platform", "android-capacitor")
            .put("sdk", Build.VERSION.SDK_INT)
            .put("model", Build.MODEL ?: "")
            .toString()
    }
}
