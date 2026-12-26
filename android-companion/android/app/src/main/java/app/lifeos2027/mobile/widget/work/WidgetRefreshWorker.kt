package app.lifeos2027.mobile.widget.work

import android.content.Context
import androidx.glance.appwidget.updateAll
import androidx.work.CoroutineWorker
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import app.lifeos2027.mobile.widget.ui.AiDumpWidget
import app.lifeos2027.mobile.widget.ui.HabitTrackerWidget
import app.lifeos2027.mobile.widget.ui.TodayTasksWidget
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch
import java.util.concurrent.TimeUnit

/**
 * Periodically refreshes all 3 Jetpack Glance widgets every 30 minutes
 * to update relative timestamps, flag stale snapshots, and detect Asia/Baghdad date rollover.
 * Does NOT call Apps Script directly (no SECRET_SYNC_KEY stored in background workers).
 */
class WidgetRefreshWorker(
    appContext: Context,
    params: WorkerParameters,
) : CoroutineWorker(appContext, params) {

    override suspend fun doWork(): Result {
        return try {
            WidgetUpdater.refreshAll(applicationContext)
            Result.success()
        } catch (_: Exception) {
            Result.retry()
        }
    }
}

object WidgetUpdater {
    private const val PERIODIC_WORK_NAME = "lifeos_2027_widget_refresh"
    private val bgScope = CoroutineScope(SupervisorJob() + Dispatchers.IO)

    suspend fun refreshAll(context: Context) {
        val appCtx = context.applicationContext
        AiDumpWidget().updateAll(appCtx)
        TodayTasksWidget().updateAll(appCtx)
        HabitTrackerWidget().updateAll(appCtx)
    }

    fun refreshAllAsync(context: Context) {
        val appCtx = context.applicationContext
        bgScope.launch {
            try {
                refreshAll(appCtx)
            } catch (_: Exception) {
                // Best-effort update; periodic worker will retry
            }
        }
    }

    fun schedulePeriodicRefresh(context: Context, intervalMinutes: Long = 30L) {
        val safeMinutes = intervalMinutes.coerceIn(30L, 60L)
        val request = PeriodicWorkRequestBuilder<WidgetRefreshWorker>(
            safeMinutes,
            TimeUnit.MINUTES
        ).build()

        WorkManager.getInstance(context.applicationContext).enqueueUniquePeriodicWork(
            PERIODIC_WORK_NAME,
            ExistingPeriodicWorkPolicy.KEEP,
            request
        )
    }
}
