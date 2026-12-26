package app.lifeos2027.mobile

import android.Manifest
import android.annotation.SuppressLint
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Bundle
import android.webkit.PermissionRequest
import android.webkit.WebChromeClient
import androidx.activity.result.contract.ActivityResultContracts
import androidx.core.content.ContextCompat
import app.lifeos2027.mobile.bridge.WebViewBridge
import app.lifeos2027.mobile.widget.util.WidgetIntents
import app.lifeos2027.mobile.widget.work.WidgetUpdater
import com.getcapacitor.BridgeActivity

/**
 * Capacitor BridgeActivity host for 2027 Life OS (phone + HONOR MagicPad 2).
 * - Exposes `window.AndroidWidgetBridge` to the Netlify PWA WebView.
 * - Routes widget deep links (`lifeos2027://braindump?voice=1`, `today`, `tasks`, `habits`)
 *   to the PWA hash router without embedding SECRET_SYNC_KEY in any intent or URL.
 * - Drains queued habit toggles from the Habit Tracker widget back into the PWA on resume.
 */
class MainActivity : BridgeActivity() {

    private var pendingWebPermissionRequest: PermissionRequest? = null
    private var pendingHashAfterLoad: String? = null

    private val audioPermLauncher = registerForActivityResult(
        ActivityResultContracts.RequestPermission()
    ) { granted ->
        val req = pendingWebPermissionRequest
        pendingWebPermissionRequest = null
        if (req != null) {
            if (granted) req.grant(req.resources) else req.deny()
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        val webView = bridge?.webView
        if (webView != null) {
            webView.settings.domStorageEnabled = true
            webView.settings.javaScriptEnabled = true
            webView.addJavascriptInterface(WebViewBridge(applicationContext), "AndroidWidgetBridge")

            // Allow SpeechRecognition / microphone inside AI Brain Dump once runtime permission is granted
            webView.webChromeClient = object : WebChromeClient() {
                override fun onPermissionRequest(request: PermissionRequest) {
                    val wantsAudio = request.resources.contains(PermissionRequest.RESOURCE_AUDIO_CAPTURE)
                    if (!wantsAudio) {
                        request.deny()
                        return
                    }
                    val hasPerm = ContextCompat.checkSelfPermission(
                        this@MainActivity,
                        Manifest.permission.RECORD_AUDIO
                    ) == PackageManager.PERMISSION_GRANTED
                    if (hasPerm) {
                        request.grant(request.resources)
                    } else {
                        pendingWebPermissionRequest = request
                        audioPermLauncher.launch(Manifest.permission.RECORD_AUDIO)
                    }
                }
            }
        }

        // Schedule periodic 30-minute WorkManager widget freshness refresh
        WidgetUpdater.schedulePeriodicRefresh(applicationContext)
        handleIncomingIntent(intent)
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        handleIncomingIntent(intent)
    }

    override fun onResume() {
        super.onResume()
        drainQueuedWidgetActions()
        pendingHashAfterLoad?.let { hash ->
            pushHashToWebView(hash)
            pendingHashAfterLoad = null
        }
    }

    private fun handleIncomingIntent(intent: Intent?) {
        if (intent == null) return

        // Support optional Android ACTION_VOICE_SEARCH_HINT launch
        if (intent.action == "android.speech.action.VOICE_SEARCH_HANDS_FREE") {
            applyRoute("#braindump?voice=1")
            return
        }

        val uri = intent.data
        val routeFromUri = uri?.takeIf { it.scheme == "lifeos2027" }?.host?.lowercase()?.trim()
        val voiceFromUri = uri?.getQueryParameter("voice") == "1" || uri?.getQueryParameter("mic") == "1"

        val route = routeFromUri
            ?: intent.getStringExtra(WidgetIntents.EXTRA_ROUTE)?.lowercase()?.trim()
            ?: return
        val voice = voiceFromUri || intent.getBooleanExtra(WidgetIntents.EXTRA_VOICE, false)

        val hash = when (route) {
            "braindump" -> if (voice) "#braindump?voice=1" else "#braindump"
            "tasks", "habits", "today", "calendar", "journal", "mandala", "vision", "books", "review" -> "#$route"
            else -> "#today"
        }
        applyRoute(hash)
    }

    private fun applyRoute(hash: String) {
        val webView = bridge?.webView
        if (webView == null) {
            pendingHashAfterLoad = hash
            return
        }
        // Delay slightly on cold launch so the PWA hashchange listener is attached
        webView.postDelayed({ pushHashToWebView(hash) }, 220)
    }

    private fun pushHashToWebView(hash: String) {
        val safeHash = hash.replace("'", "")
        val js = "try{if(location.hash==='$safeHash'){window.dispatchEvent(new HashChangeEvent('hashchange'));}else{location.hash='$safeHash';}}catch(e){}"
        bridge?.webView?.evaluateJavascript(js, null)
    }

    private fun drainQueuedWidgetActions() {
        bridge?.webView?.postDelayed({
            bridge?.webView?.evaluateJavascript(
                "try{window.LifeOS&&window.LifeOS.widgets&&window.LifeOS.widgets.drainPendingActions();}catch(e){}",
                null
            )
        }, 350)
    }
}
