package app.lifeos2027.mobile.widget.util

import android.content.Context
import android.content.Intent
import android.net.Uri
import android.speech.RecognizerIntent
import androidx.glance.action.Action
import androidx.glance.appwidget.action.actionStartActivity
import app.lifeos2027.mobile.MainActivity

/**
 * Safe Intent & Glance Action factories for 2027 Life OS widgets.
 * Strictly NO credentials, tokens, or SECRET_SYNC_KEY in any intent or URI.
 */
object WidgetIntents {
    const val EXTRA_ROUTE = "lifeos_route"
    const val EXTRA_VOICE = "lifeos_voice"

    private val ALLOWED_ROUTES = setOf(
        "today", "tasks", "habits", "braindump", "calendar",
        "journal", "mandala", "vision", "books", "review"
    )

    fun appRouteIntent(
        context: Context,
        route: String,
        autoVoice: Boolean = false,
    ): Intent {
        val safeRoute = route.lowercase().trim().let { if (it in ALLOWED_ROUTES) it else "today" }
        val uri = if (safeRoute == "braindump" && autoVoice) {
            Uri.parse("lifeos2027://braindump?voice=1")
        } else {
            Uri.parse("lifeos2027://$safeRoute")
        }
        return Intent(context, MainActivity::class.java).apply {
            action = Intent.ACTION_VIEW
            data = uri
            flags = Intent.FLAG_ACTIVITY_NEW_TASK or
                Intent.FLAG_ACTIVITY_SINGLE_TOP or
                Intent.FLAG_ACTIVITY_CLEAR_TOP
            putExtra(EXTRA_ROUTE, safeRoute)
            putExtra(EXTRA_VOICE, autoVoice)
        }
    }

    fun openRouteAction(
        context: Context,
        route: String,
        autoVoice: Boolean = false,
    ): Action = actionStartActivity(appRouteIntent(context, route, autoVoice))

    /**
     * Direct Brain Dump voice dictation shortcut (#braindump?voice=1).
     */
    fun voiceBrainDumpAction(context: Context): Action =
        actionStartActivity(appRouteIntent(context, "braindump", autoVoice = true))

    /**
     * Optional system ACTION_VOICE_SEARCH_HINT intent (if invoking an external voice prompt).
     */
    fun systemVoiceHintIntent(languageTag: String = "ar-IQ"): Intent =
        Intent(RecognizerIntent.ACTION_VOICE_SEARCH_HINT).apply {
            flags = Intent.FLAG_ACTIVITY_NEW_TASK
            putExtra(RecognizerIntent.EXTRA_LANGUAGE, languageTag)
        }
}
