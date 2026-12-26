package app.lifeos2027.mobile.widget.actions

import android.content.Context
import androidx.glance.GlanceId
import androidx.glance.action.ActionParameters
import androidx.glance.appwidget.action.ActionCallback
import app.lifeos2027.mobile.widget.data.WidgetSnapshotStore
import app.lifeos2027.mobile.widget.util.BidiText
import app.lifeos2027.mobile.widget.util.WidgetIntents
import app.lifeos2027.mobile.widget.work.WidgetUpdater

object WidgetActionKeys {
    val HABIT_ID = ActionParameters.Key<String>("habit_id")
}

/**
 * Optimistically toggles a habit inside the widget snapshot and queues
 * a replay action for the Capacitor WebView bridge to commit on next app open.
 */
class ToggleHabitAction : ActionCallback {
    override suspend fun onAction(
        context: Context,
        glanceId: GlanceId,
        parameters: ActionParameters,
    ) {
        val habitId = parameters[WidgetActionKeys.HABIT_ID].orEmpty()
        if (habitId.isBlank()) return
        val toggled = WidgetSnapshotStore.queueHabitToggle(context, habitId)
        if (toggled) {
            WidgetUpdater.refreshAll(context)
        }
    }
}

/**
 * 1-tap widget refresh button: updates timestamps/layout immediately.
 * If the snapshot is stale or outdated (past Asia/Baghdad midnight), opens the app
 * cleanly to pull a fresh sync (no SECRET_SYNC_KEY ever stored in widgets).
 */
class RefreshWidgetsAction : ActionCallback {
    override suspend fun onAction(
        context: Context,
        glanceId: GlanceId,
        parameters: ActionParameters,
    ) {
        val snapshot = WidgetSnapshotStore.loadSnapshot(context)
        val stale = BidiText.isStale(
            snapshotDate = snapshot.date,
            updatedAtIso = snapshot.updatedAt,
            savedAtEpochMs = snapshot.savedAtEpochMs,
            timezone = snapshot.timezone,
        )
        WidgetUpdater.refreshAll(context)
        if (stale) {
            context.startActivity(WidgetIntents.appRouteIntent(context, "today"))
        }
    }
}
