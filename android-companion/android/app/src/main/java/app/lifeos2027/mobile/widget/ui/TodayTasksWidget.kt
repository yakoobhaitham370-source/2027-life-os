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
import androidx.glance.action.clickable
import androidx.glance.appwidget.GlanceAppWidget
import androidx.glance.appwidget.GlanceAppWidgetReceiver
import androidx.glance.appwidget.SizeMode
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
import app.lifeos2027.mobile.widget.data.WidgetQ1Goal
import app.lifeos2027.mobile.widget.data.WidgetSnapshot
import app.lifeos2027.mobile.widget.data.WidgetSnapshotStore
import app.lifeos2027.mobile.widget.data.WidgetTask
import app.lifeos2027.mobile.widget.theme.WidgetColors
import app.lifeos2027.mobile.widget.theme.WidgetPalette
import app.lifeos2027.mobile.widget.util.BidiText
import app.lifeos2027.mobile.widget.util.WidgetIntents

/**
 * Widget 2: Today's MITs & Open Tasks.
 * Shows up to 3 pinned MITs with emerald accent styling at top, followed by open tasks.
 * Tapping MIT rows opens #today; tapping task rows opens #tasks.
 */
class TodayTasksWidget : GlanceAppWidget() {

    override val sizeMode: SizeMode = SizeMode.Responsive(
        setOf(PHONE_COMPACT, TABLET_WIDE)
    )

    override suspend fun provideGlance(context: Context, id: GlanceId) {
        val snapshot = WidgetSnapshotStore.loadSnapshot(context)
        provideContent {
            val palette = WidgetColors.forTheme(snapshot.theme)
            val isTablet = LocalSize.current.width >= 340.dp && LocalSize.current.height >= 190.dp
            TodayTasksContent(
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
private fun TodayTasksContent(
    context: Context,
    snapshot: WidgetSnapshot,
    palette: WidgetPalette,
    isTablet: Boolean,
) {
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
                .clickable(WidgetIntents.openRouteAction(context, "today"))
                .padding(bottom = 8.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text(
                text = "Today's MITs & Tasks",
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
                    .background(palette.subtle)
                    .cornerRadius(6.dp)
                    .padding(horizontal = 7.dp, vertical = 3.dp),
            ) {
                Text(
                    text = BidiText.isolateLtr("${snapshot.stats.tasksDone}/${snapshot.stats.tasksTotal}"),
                    style = TextStyle(
                        color = palette.textPrimary,
                        fontSize = 11.sp,
                        fontFamily = FontFamily.Monospace,
                        fontWeight = FontWeight.Bold,
                    ),
                )
            }
        }

        // MagicPad 2 tablet Q1 strip
        if (isTablet && snapshot.q1.goals.isNotEmpty()) {
            Q1CompactStrip(
                goals = snapshot.q1.goals,
                palette = palette,
                context = context,
            )
            Spacer(modifier = GlanceModifier.height(8.dp))
        }

        val combinedEmpty = snapshot.mits.isEmpty() && snapshot.tasks.isEmpty()
        if (combinedEmpty) {
            Column(
                modifier = GlanceModifier
                    .fillMaxWidth()
                    .defaultWeight()
                    .background(palette.surface)
                    .cornerRadius(10.dp)
                    .clickable(WidgetIntents.openRouteAction(context, "tasks"))
                    .padding(14.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalAlignment = Alignment.CenterHorizontally,
            ) {
                Text(
                    text = if (snapshot.isEmpty) "Open 2027 Life OS to sync" else "Clear runway for today",
                    style = TextStyle(
                        color = palette.textPrimary,
                        fontSize = 13.sp,
                        fontWeight = FontWeight.Medium,
                    ),
                )
                Spacer(modifier = GlanceModifier.height(3.dp))
                Text(
                    text = "Tap to open Tasks",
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
                items(snapshot.mits, itemId = { it.id.hashCode().toLong() }) { mit ->
                    Column(modifier = GlanceModifier.fillMaxWidth().padding(bottom = 5.dp)) {
                        TaskRowCard(
                            context = context,
                            task = mit,
                            isMit = true,
                            palette = palette,
                        )
                    }
                }
                items(snapshot.tasks, itemId = { (it.id + "_t").hashCode().toLong() }) { task ->
                    Column(modifier = GlanceModifier.fillMaxWidth().padding(bottom = 5.dp)) {
                        TaskRowCard(
                            context = context,
                            task = task,
                            isMit = false,
                            palette = palette,
                        )
                    }
                }
            }
        }

        WidgetFooterRow(snapshot = snapshot, palette = palette)
    }
}

@Composable
private fun Q1CompactStrip(
    goals: List<WidgetQ1Goal>,
    palette: WidgetPalette,
    context: Context,
) {
    Row(
        modifier = GlanceModifier
            .fillMaxWidth()
            .clickable(WidgetIntents.openRouteAction(context, "mandala")),
    ) {
        goals.take(3).forEachIndexed { idx, goal ->
            if (idx > 0) Spacer(modifier = GlanceModifier.width(6.dp))
            Column(
                modifier = GlanceModifier
                    .defaultWeight()
                    .background(palette.subtle)
                    .cornerRadius(8.dp)
                    .padding(horizontal = 8.dp, vertical = 6.dp),
            ) {
                Text(
                    text = BidiText.isolateAuto(goal.title),
                    style = TextStyle(
                        color = palette.textPrimary,
                        fontSize = 11.sp,
                        fontWeight = FontWeight.Medium,
                    ),
                    maxLines = 1,
                )
                Text(
                    text = BidiText.isolateLtr("${goal.progressPct}%"),
                    style = TextStyle(
                        color = palette.accentText,
                        fontSize = 10.sp,
                        fontFamily = FontFamily.Monospace,
                        fontWeight = FontWeight.Bold,
                    ),
                    maxLines = 1,
                )
            }
        }
    }
}

@Composable
private fun TaskRowCard(
    context: Context,
    task: WidgetTask,
    isMit: Boolean,
    palette: WidgetPalette,
) {
    val targetRoute = if (isMit) "today" else "tasks"
    val timeLabel = when {
        task.startTime.isNotBlank() && task.endTime.isNotBlank() ->
            "${BidiText.formatTime12Short(task.startTime)}–${BidiText.formatTime12Short(task.endTime)}"
        task.startTime.isNotBlank() -> BidiText.formatTime12Short(task.startTime)
        task.overdue -> BidiText.isolateLtr("Overdue")
        else -> ""
    }

    Row(
        modifier = GlanceModifier
            .fillMaxWidth()
            .background(if (isMit) palette.accentSoft else palette.surface)
            .cornerRadius(9.dp)
            .clickable(WidgetIntents.openRouteAction(context, targetRoute))
            .padding(horizontal = 9.dp, vertical = 7.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        // Left emerald bar for MITs, subtle bar for high-priority/overdue tasks
        Box(
            modifier = GlanceModifier
                .width(3.dp)
                .height(22.dp)
                .cornerRadius(2.dp)
                .background(
                    when {
                        isMit -> palette.accent
                        task.overdue -> palette.danger
                        task.priority == "high" -> palette.warning
                        else -> palette.border
                    }
                ),
        ) {}
        Spacer(modifier = GlanceModifier.width(8.dp))

        if (isMit) {
            Image(
                provider = ImageProvider(R.drawable.ic_widget_star),
                contentDescription = "MIT",
                modifier = GlanceModifier.size(13.dp),
                colorFilter = ColorFilter.tint(if (task.completed) palette.textMuted else palette.accentText),
            )
            Spacer(modifier = GlanceModifier.width(5.dp))
        }

        Column(modifier = GlanceModifier.defaultWeight()) {
            Text(
                text = BidiText.wrapMixed(task.title),
                style = TextStyle(
                    color = if (task.completed) palette.textMuted else palette.textPrimary,
                    fontSize = 12.sp,
                    fontWeight = if (isMit) FontWeight.Bold else FontWeight.Medium,
                ),
                maxLines = 1,
            )
            if (timeLabel.isNotBlank()) {
                Text(
                    text = timeLabel,
                    style = TextStyle(
                        color = if (task.overdue) palette.danger else palette.textMuted,
                        fontSize = 10.sp,
                        fontFamily = FontFamily.Monospace,
                    ),
                    maxLines = 1,
                )
            }
        }

        if (isMit) {
            Spacer(modifier = GlanceModifier.width(6.dp))
            Text(
                text = if (task.completed) "DONE" else "MIT",
                style = TextStyle(
                    color = palette.accentText,
                    fontSize = 9.sp,
                    fontFamily = FontFamily.Monospace,
                    fontWeight = FontWeight.Bold,
                ),
                maxLines = 1,
            )
        }
    }
}

class TodayTasksWidgetReceiver : GlanceAppWidgetReceiver() {
    override val glanceAppWidget: GlanceAppWidget = TodayTasksWidget()
}
