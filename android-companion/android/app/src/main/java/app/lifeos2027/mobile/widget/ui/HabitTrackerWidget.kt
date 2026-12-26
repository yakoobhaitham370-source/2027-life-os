package app.lifeos2027.mobile.widget.ui

import android.content.Context
import androidx.compose.runtime.Composable
import androidx.compose.ui.unit.DpSize
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.glance.ColorFilter
import androidx.glance.GlanceId
import androidx.glance.GlanceModifier
import androidx.glance.Image
import androidx.glance.ImageProvider
import androidx.glance.LocalContext
import androidx.glance.LocalSize
import androidx.glance.action.actionParametersOf
import androidx.glance.action.clickable
import androidx.glance.appwidget.GlanceAppWidget
import androidx.glance.appwidget.GlanceAppWidgetReceiver
import androidx.glance.appwidget.SizeMode
import androidx.glance.appwidget.action.actionRunCallback
import androidx.glance.appwidget.cornerRadius
import androidx.glance.appwidget.lazy.LazyColumn
import androidx.glance.appwidget.lazy.items
import androidx.glance.appwidget.provideContent
import androidx.glance.background
import androidx.glance.layout.Alignment
import androidx.glance.layout.Box
import androidx.glance.layout.Column
import androidx.glance.layout.Row
import androidx.glance.layout.Spacer
import androidx.glance.layout.fillMaxSize
import androidx.glance.layout.fillMaxWidth
import androidx.glance.layout.height
import androidx.glance.layout.padding
import androidx.glance.layout.size
import androidx.glance.layout.width
import androidx.glance.text.FontFamily
import androidx.glance.text.FontWeight
import androidx.glance.text.Text
import androidx.glance.text.TextStyle
import app.lifeos2027.mobile.R
import app.lifeos2027.mobile.widget.actions.ToggleHabitAction
import app.lifeos2027.mobile.widget.actions.WidgetActionKeys
import app.lifeos2027.mobile.widget.data.WidgetHabit
import app.lifeos2027.mobile.widget.data.WidgetSnapshot
import app.lifeos2027.mobile.widget.data.WidgetSnapshotStore
import app.lifeos2027.mobile.widget.theme.WidgetColors
import app.lifeos2027.mobile.widget.theme.WidgetPalette
import app.lifeos2027.mobile.widget.util.BidiText
import app.lifeos2027.mobile.widget.util.WidgetIntents

/**
 * Widget 3: Today's Habit Tracker.
 * Shows completion state, streak badge, numeric target progress, and amber "Don't miss twice" alert.
 * Check button posts an optimistic queued toggle to the WebView bridge; row body opens #habits.
 */
class HabitTrackerWidget : GlanceAppWidget() {

    override val sizeMode: SizeMode = SizeMode.Responsive(
        setOf(PHONE_COMPACT, TABLET_WIDE)
    )

    override suspend fun provideGlance(context: Context, id: GlanceId) {
        val snapshot = WidgetSnapshotStore.loadSnapshot(context)
        provideContent {
            val palette = WidgetColors.forTheme(snapshot.theme)
            val isTablet = LocalSize.current.width >= 340.dp && LocalSize.current.height >= 190.dp
            HabitTrackerContent(
                context = LocalContext.current,
                snapshot = snapshot,
                palette = palette,
                isTablet = isTablet,
            )
        }
    }

    companion object {
        private val PHONE_COMPACT = DpSize(250.dp, 130.dp)
        private val TABLET_WIDE = DpSize(360.dp, 210.dp)
    }
}

@Composable
private fun HabitTrackerContent(
    context: Context,
    snapshot: WidgetSnapshot,
    palette: WidgetPalette,
    isTablet: Boolean,
) {
    val pct = if (snapshot.stats.habitsTotal > 0) {
        ((snapshot.stats.habitsDone * 100) / snapshot.stats.habitsTotal).coerceIn(0, 100)
    } else 0

    Column(
        modifier = GlanceModifier
            .fillMaxSize()
            .background(palette.canvas)
            .cornerRadius(16.dp)
            .padding(if (isTablet) 14.dp else 12.dp),
    ) {
        // Header row
        Row(
            modifier = GlanceModifier
                .fillMaxWidth()
                .clickable(WidgetIntents.openRouteAction(context, "habits"))
                .padding(bottom = 8.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text(
                text = "Today's Habits",
                style = TextStyle(
                    color = palette.textPrimary,
                    fontSize = if (isTablet) 15.sp else 14.sp,
                    fontWeight = FontWeight.Bold,
                ),
                maxLines = 1,
                modifier = GlanceModifier.defaultWeight(),
            )
            Box(
                modifier = GlanceModifier
                    .background(if (pct == 100 && snapshot.stats.habitsTotal > 0) palette.accentSoft else palette.subtle)
                    .cornerRadius(6.dp)
                    .padding(horizontal = 7.dp, vertical = 3.dp),
            ) {
                Text(
                    text = BidiText.isolateLtr("${snapshot.stats.habitsDone}/${snapshot.stats.habitsTotal} · $pct%"),
                    style = TextStyle(
                        color = if (pct == 100 && snapshot.stats.habitsTotal > 0) palette.accentText else palette.textPrimary,
                        fontSize = 11.sp,
                        fontFamily = FontFamily.Monospace,
                        fontWeight = FontWeight.Bold,
                    ),
                )
            }
        }

        if (snapshot.habits.isEmpty()) {
            Column(
                modifier = GlanceModifier
                    .fillMaxWidth()
                    .defaultWeight()
                    .background(palette.surface)
                    .cornerRadius(10.dp)
                    .clickable(WidgetIntents.openRouteAction(context, "habits"))
                    .padding(14.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalAlignment = Alignment.CenterHorizontally,
            ) {
                Text(
                    text = if (snapshot.isEmpty) "Open 2027 Life OS to sync" else "Rest day — no scheduled habits",
                    style = TextStyle(
                        color = palette.textPrimary,
                        fontSize = 13.sp,
                        fontWeight = FontWeight.Medium,
                    ),
                )
                Spacer(modifier = GlanceModifier.height(3.dp))
                Text(
                    text = "Tap to open Habits",
                    style = TextStyle(
                        color = palette.textMuted,
                        fontSize = 11.sp,
                    ),
                )
            }
        } else {
            LazyColumn(
                modifier = GlanceModifier.fillMaxWidth().defaultWeight(),
            ) {
                items(snapshot.habits, itemId = { it.id.hashCode().toLong() }) { habit ->
                    Column(modifier = GlanceModifier.fillMaxWidth().padding(bottom = 5.dp)) {
                        HabitRowCard(
                            context = context,
                            habit = habit,
                            palette = palette,
                            isTablet = isTablet,
                        )
                    }
                }
            }
        }

        WidgetFooterRow(snapshot = snapshot, palette = palette)
    }
}

@Composable
private fun HabitRowCard(
    context: Context,
    habit: WidgetHabit,
    palette: WidgetPalette,
    isTablet: Boolean,
) {
    val isNumeric = habit.type == "numeric"
    val progressText = if (isNumeric) {
        val unitPart = if (habit.unit.isNotBlank()) " ${habit.unit}" else ""
        BidiText.isolateLtr("${BidiText.formatNumber(habit.value)}/${BidiText.formatNumber(habit.targetValue)}$unitPart")
    } else ""

    Row(
        modifier = GlanceModifier
            .fillMaxWidth()
            .background(if (habit.neverMissTwice && !habit.completed) palette.warningSoft else palette.surface)
            .cornerRadius(9.dp)
            .padding(horizontal = 8.dp, vertical = 6.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        // Optimistic 1-tap toggle button (queued back to WebView bridge)
        Box(
            modifier = GlanceModifier
                .size(34.dp)
                .cornerRadius(8.dp)
                .background(if (habit.completed) palette.accent else palette.subtle)
                .clickable(
                    actionRunCallback<ToggleHabitAction>(
                        actionParametersOf(WidgetActionKeys.HABIT_ID to habit.id)
                    )
                ),
            contentAlignment = Alignment.Center,
        ) {
            Image(
                provider = ImageProvider(
                    if (habit.completed) R.drawable.ic_widget_check else R.drawable.ic_widget_circle
                ),
                contentDescription = if (habit.completed) "Mark incomplete" else "Complete habit",
                modifier = GlanceModifier.size(16.dp),
                colorFilter = ColorFilter.tint(
                    if (habit.completed) palette.onAccent else palette.textMuted
                ),
            )
        }

        Spacer(modifier = GlanceModifier.width(9.dp))

        // Row body opens #habits
        Column(
            modifier = GlanceModifier
                .defaultWeight()
                .clickable(WidgetIntents.openRouteAction(context, "habits")),
        ) {
            Text(
                text = BidiText.wrapMixed(habit.title),
                style = TextStyle(
                    color = if (habit.completed) palette.textMuted else palette.textPrimary,
                    fontSize = 12.sp,
                    fontWeight = FontWeight.Medium,
                ),
                maxLines = 1,
            )
            if (isNumeric || habit.neverMissTwice) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    if (isNumeric) {
                        Text(
                            text = progressText,
                            style = TextStyle(
                                color = palette.textMuted,
                                fontSize = 10.sp,
                                fontFamily = FontFamily.Monospace,
                            ),
                            maxLines = 1,
                        )
                    }
                    if (habit.neverMissTwice && !habit.completed) {
                        if (isNumeric) Spacer(modifier = GlanceModifier.width(6.dp))
                        Text(
                            text = "Don't miss twice",
                            style = TextStyle(
                                color = palette.warning,
                                fontSize = 10.sp,
                                fontWeight = FontWeight.Bold,
                            ),
                            maxLines = 1,
                        )
                    }
                }
            }
        }

        Spacer(modifier = GlanceModifier.width(6.dp))

        // Streak badge
        Box(
            modifier = GlanceModifier
                .background(if (habit.streak > 0) palette.accentSoft else palette.subtle)
                .cornerRadius(6.dp)
                .padding(horizontal = if (isTablet) 7.dp else 6.dp, vertical = 3.dp),
        ) {
            Text(
                text = BidiText.isolateLtr("${habit.streak}d"),
                style = TextStyle(
                    color = if (habit.streak > 0) palette.accentText else palette.textMuted,
                    fontSize = 10.sp,
                    fontFamily = FontFamily.Monospace,
                    fontWeight = FontWeight.Bold,
                ),
                maxLines = 1,
            )
        }
    }
}

class HabitTrackerWidgetReceiver : GlanceAppWidgetReceiver() {
    override val glanceAppWidget: GlanceAppWidget = HabitTrackerWidget()
}
