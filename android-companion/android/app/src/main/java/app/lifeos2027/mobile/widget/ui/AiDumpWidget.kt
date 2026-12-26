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
import app.lifeos2027.mobile.widget.data.WidgetSnapshot
import app.lifeos2027.mobile.widget.data.WidgetSnapshotStore
import app.lifeos2027.mobile.widget.theme.WidgetColors
import app.lifeos2027.mobile.widget.theme.WidgetPalette
import app.lifeos2027.mobile.widget.util.BidiText
import app.lifeos2027.mobile.widget.util.WidgetIntents

/**
 * Widget 1: AI Brain Dump (1-tap launch + optional voice dictation shortcut).
 * Scales smoothly from compact phone (4x2) to HONOR MagicPad 2 tablet (5x3 / 6x3).
 */
class AiDumpWidget : GlanceAppWidget() {

    override val sizeMode: SizeMode = SizeMode.Responsive(
        setOf(PHONE_COMPACT, TABLET_WIDE)
    )

    override suspend fun provideGlance(context: Context, id: GlanceId) {
        val snapshot = WidgetSnapshotStore.loadSnapshot(context)
        provideContent {
            val palette = WidgetColors.forTheme(snapshot.theme)
            val isTablet = LocalSize.current.width >= 340.dp && LocalSize.current.height >= 170.dp
            AiDumpContent(
                context = LocalContext.current,
                snapshot = snapshot,
                palette = palette,
                isTablet = isTablet,
            )
        }
    }

    companion object {
        private val PHONE_COMPACT = DpSize(250.dp, 110.dp)
        private val TABLET_WIDE = DpSize(360.dp, 190.dp)
    }
}

@Composable
private fun AiDumpContent(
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
            .padding(if (isTablet) 16.dp else 12.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        // Main 1-tap launch card
        Row(
            modifier = GlanceModifier
                .fillMaxWidth()
                .background(palette.surface)
                .cornerRadius(12.dp)
                .clickable(WidgetIntents.openRouteAction(context, "braindump"))
                .padding(if (isTablet) 14.dp else 12.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Box(
                modifier = GlanceModifier
                    .size(if (isTablet) 42.dp else 36.dp)
                    .background(palette.accent)
                    .cornerRadius(10.dp),
                contentAlignment = Alignment.Center,
            ) {
                Image(
                    provider = ImageProvider(R.drawable.ic_widget_spark),
                    contentDescription = "AI Brain Dump",
                    modifier = GlanceModifier.size(20.dp),
                    colorFilter = ColorFilter.tint(palette.onAccent),
                )
            }

            Spacer(modifier = GlanceModifier.width(12.dp))

            Column(modifier = GlanceModifier.defaultWeight()) {
                Text(
                    text = "AI Brain Dump",
                    style = TextStyle(
                        color = palette.textPrimary,
                        fontSize = if (isTablet) 17.sp else 15.sp,
                        fontWeight = FontWeight.Bold,
                    ),
                    maxLines = 1,
                )
                Spacer(modifier = GlanceModifier.height(2.dp))
                Text(
                    text = BidiText.isolateAuto(
                        if (isTablet) "Write or dictate · EN / عربي (IQ)"
                        else "Tap to sort · EN / عربي"
                    ),
                    style = TextStyle(
                        color = palette.textMuted,
                        fontSize = if (isTablet) 12.sp else 11.sp,
                    ),
                    maxLines = 1,
                )
            }

            Spacer(modifier = GlanceModifier.width(8.dp))

            // 1-tap voice dictation button (#braindump?voice=1)
            Box(
                modifier = GlanceModifier
                    .size(if (isTablet) 44.dp else 40.dp)
                    .background(palette.accentSoft)
                    .cornerRadius(10.dp)
                    .clickable(WidgetIntents.voiceBrainDumpAction(context)),
                contentAlignment = Alignment.Center,
            ) {
                Image(
                    provider = ImageProvider(R.drawable.ic_widget_mic),
                    contentDescription = "Dictate Brain Dump",
                    modifier = GlanceModifier.size(19.dp),
                    colorFilter = ColorFilter.tint(palette.accentText),
                )
            }
        }

        if (isTablet) {
            Spacer(modifier = GlanceModifier.height(10.dp))
            // MagicPad 2 tablet snapshot strip (MITs, Tasks, Habits)
            Row(modifier = GlanceModifier.fillMaxWidth()) {
                StatTile(
                    label = "MITs",
                    value = "${snapshot.mits.count { it.completed }}/${snapshot.mits.size}",
                    palette = palette,
                    modifier = GlanceModifier
                        .defaultWeight()
                        .clickable(WidgetIntents.openRouteAction(context, "today")),
                )
                Spacer(modifier = GlanceModifier.width(8.dp))
                StatTile(
                    label = "Tasks",
                    value = "${snapshot.stats.tasksDone}/${snapshot.stats.tasksTotal}",
                    palette = palette,
                    modifier = GlanceModifier
                        .defaultWeight()
                        .clickable(WidgetIntents.openRouteAction(context, "tasks")),
                )
                Spacer(modifier = GlanceModifier.width(8.dp))
                StatTile(
                    label = "Habits",
                    value = "${snapshot.stats.habitsDone}/${snapshot.stats.habitsTotal}",
                    palette = palette,
                    modifier = GlanceModifier
                        .defaultWeight()
                        .clickable(WidgetIntents.openRouteAction(context, "habits")),
                )
            }
            if (snapshot.q1.label.isNotBlank()) {
                Spacer(modifier = GlanceModifier.height(8.dp))
                Text(
                    text = BidiText.isolateAuto(snapshot.q1.label),
                    style = TextStyle(
                        color = palette.textMuted,
                        fontSize = 11.sp,
                        fontWeight = FontWeight.Medium,
                    ),
                    maxLines = 1,
                )
            }
        }

        Spacer(modifier = GlanceModifier.defaultWeight())
        WidgetFooterRow(snapshot = snapshot, palette = palette)
    }
}

@Composable
private fun StatTile(
    label: String,
    value: String,
    palette: WidgetPalette,
    modifier: GlanceModifier = GlanceModifier,
) {
    Column(
        modifier = modifier
            .background(palette.subtle)
            .cornerRadius(10.dp)
            .padding(horizontal = 10.dp, vertical = 8.dp),
    ) {
        Text(
            text = label,
            style = TextStyle(
                color = palette.textMuted,
                fontSize = 10.sp,
                fontWeight = FontWeight.Medium,
            ),
            maxLines = 1,
        )
        Spacer(modifier = GlanceModifier.height(2.dp))
        Text(
            text = BidiText.isolateLtr(value),
            style = TextStyle(
                color = palette.textPrimary,
                fontSize = 15.sp,
                fontFamily = FontFamily.Monospace,
                fontWeight = FontWeight.Bold,
            ),
            maxLines = 1,
        )
    }
}

class AiDumpWidgetReceiver : GlanceAppWidgetReceiver() {
    override val glanceAppWidget: GlanceAppWidget = AiDumpWidget()
}
