package app.lifeos2027.mobile.widget.ui

import androidx.compose.runtime.Composable
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.glance.ColorFilter
import androidx.glance.GlanceModifier
import androidx.glance.Image
import androidx.glance.ImageProvider
import androidx.glance.action.clickable
import androidx.glance.appwidget.action.actionRunCallback
import androidx.glance.appwidget.cornerRadius
import androidx.glance.background
import androidx.glance.layout.Alignment
import androidx.glance.layout.Box
import androidx.glance.layout.Row
import androidx.glance.layout.Spacer
import androidx.glance.layout.fillMaxWidth
import androidx.glance.layout.padding
import androidx.glance.layout.size
import androidx.glance.layout.width
import androidx.glance.text.FontFamily
import androidx.glance.text.FontWeight
import androidx.glance.text.Text
import androidx.glance.text.TextStyle
import app.lifeos2027.mobile.R
import app.lifeos2027.mobile.widget.actions.RefreshWidgetsAction
import app.lifeos2027.mobile.widget.data.WidgetSnapshot
import app.lifeos2027.mobile.widget.theme.WidgetPalette
import app.lifeos2027.mobile.widget.util.BidiText

@Composable
fun WidgetFooterRow(
    snapshot: WidgetSnapshot,
    palette: WidgetPalette,
) {
    val stale = BidiText.isStale(
        snapshotDate = snapshot.date,
        updatedAtIso = snapshot.updatedAt,
        savedAtEpochMs = snapshot.savedAtEpochMs,
        timezone = snapshot.timezone,
    )
    val baseLabel = BidiText.formatUpdatedLabel(
        snapshotDate = snapshot.date,
        updatedAtIso = snapshot.updatedAt,
        savedAtEpochMs = snapshot.savedAtEpochMs,
        timezone = snapshot.timezone,
    )
    val label = if (snapshot.pendingActionsCount > 0) {
        "$baseLabel · ${snapshot.pendingActionsCount} queued"
    } else {
        baseLabel
    }

    Row(
        modifier = GlanceModifier.fillMaxWidth().padding(top = 6.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(
            text = label,
            style = TextStyle(
                color = if (stale) palette.warning else palette.textMuted,
                fontSize = 11.sp,
                fontFamily = FontFamily.Monospace,
                fontWeight = if (stale) FontWeight.Bold else FontWeight.Normal,
            ),
            maxLines = 1,
            modifier = GlanceModifier.defaultWeight(),
        )
        Spacer(modifier = GlanceModifier.width(6.dp))
        Box(
            modifier = GlanceModifier
                .cornerRadius(6.dp)
                .background(if (stale) palette.warningSoft else palette.subtle)
                .clickable(actionRunCallback<RefreshWidgetsAction>())
                .padding(horizontal = 7.dp, vertical = 4.dp),
            contentAlignment = Alignment.Center,
        ) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Image(
                    provider = ImageProvider(R.drawable.ic_widget_refresh),
                    contentDescription = "Refresh",
                    modifier = GlanceModifier.size(12.dp),
                    colorFilter = ColorFilter.tint(if (stale) palette.warning else palette.textMuted),
                )
                Spacer(modifier = GlanceModifier.width(4.dp))
                Text(
                    text = if (stale) "Sync" else "Refresh",
                    style = TextStyle(
                        color = if (stale) palette.warning else palette.textMuted,
                        fontSize = 10.sp,
                        fontWeight = FontWeight.Medium,
                    ),
                    maxLines = 1,
                )
            }
        }
    }
}
