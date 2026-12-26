package app.lifeos2027.mobile.widget.util

import androidx.core.text.BidiFormatter
import androidx.core.text.TextDirectionHeuristicsCompat
import java.time.Duration
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.time.format.DateTimeFormatter

/**
 * Bidirectional text & Asia/Baghdad timestamp helpers for RemoteViews / Glance.
 * RemoteViews lacks HTML dir="auto" / CSS unicode-bidi: isolate, so dynamic text
 * is wrapped with Unicode Bidi Isolate controls (FSI/PDI and LRI/PDI).
 */
object BidiText {
    private const val FSI = "\u2068" // First-Strong Isolate (acts like dir="auto")
    private const val LRI = "\u2066" // Left-to-Right Isolate (for times, dates, #tags, counts)
    private const val PDI = "\u2069" // Pop Directional Isolate

    const val DEFAULT_TIMEZONE = "Asia/Baghdad"
    private val TIME_FMT_12H = DateTimeFormatter.ofPattern("h:mm a")
    private val TIME_FMT_24H = DateTimeFormatter.ofPattern("HH:mm")

    private val bidiFormatter: BidiFormatter = BidiFormatter.getInstance()

    /**
     * Wraps mixed Arabic + English strings (e.g. "صيدلية مسار الدواء · 3:00 PM")
     * with First-Strong Isolate so trailing punctuation and LTR times never flip.
     */
    fun isolateAuto(raw: String): String {
        val clean = raw.trim()
        if (clean.isEmpty()) return ""
        return "$FSI$clean$PDI"
    }

    /**
     * Wraps strictly LTR metadata tokens (dates, times, #tags, counters).
     */
    fun isolateLtr(raw: String): String {
        val clean = raw.trim()
        if (clean.isEmpty()) return ""
        return "$LRI$clean$PDI"
    }

    /**
     * Uses AndroidX BidiFormatter with FIRSTSTRONG_LTR heuristic for full titles.
     */
    fun wrapMixed(raw: String): String {
        val clean = raw.trim()
        if (clean.isEmpty()) return ""
        val wrapped = bidiFormatter.unicodeWrap(clean, TextDirectionHeuristicsCompat.FIRSTSTRONG_LTR, true)
        return "$FSI$wrapped$PDI"
    }

    fun isFirstStrongRtl(raw: String): Boolean {
        for (ch in raw) {
            when (Character.getDirectionality(ch)) {
                Character.DIRECTIONALITY_RIGHT_TO_LEFT,
                Character.DIRECTIONALITY_RIGHT_TO_LEFT_ARABIC -> return true
                Character.DIRECTIONALITY_LEFT_TO_RIGHT -> return false
            }
        }
        return false
    }

    fun todayInZone(timezone: String = DEFAULT_TIMEZONE): String {
        val zone = safeZone(timezone)
        return LocalDate.now(zone).toString()
    }

    fun isStale(
        snapshotDate: String,
        updatedAtIso: String,
        savedAtEpochMs: Long,
        timezone: String = DEFAULT_TIMEZONE,
        staleMinutes: Long = 60L,
    ): Boolean {
        val today = todayInZone(timezone)
        if (snapshotDate.isNotBlank() && snapshotDate != today) return true
        val instant = parseInstant(updatedAtIso, savedAtEpochMs) ?: return true
        val ageMin = Duration.between(instant, Instant.now()).toMinutes()
        return ageMin >= staleMinutes
    }

    fun formatUpdatedLabel(
        snapshotDate: String,
        updatedAtIso: String,
        savedAtEpochMs: Long,
        timezone: String = DEFAULT_TIMEZONE,
    ): String {
        val instant = parseInstant(updatedAtIso, savedAtEpochMs) ?: return "Not synced yet"
        val zone = safeZone(timezone)
        val today = LocalDate.now(zone).toString()
        if (snapshotDate.isNotBlank() && snapshotDate != today) {
            return isolateLtr("Outdated · $snapshotDate")
        }
        val minutes = Duration.between(instant, Instant.now()).toMinutes().coerceAtLeast(0)
        return when {
            minutes < 1 -> isolateLtr("Updated just now")
            minutes < 60 -> isolateLtr("Updated ${minutes}m ago")
            else -> {
                val localTime = instant.atZone(zone).toLocalTime().format(TIME_FMT_24H)
                isolateLtr("Stale · $localTime")
            }
        }
    }

    fun formatTime12Short(hhmm: String): String {
        val parts = hhmm.trim().split(":")
        if (parts.size < 2) return hhmm
        val h = parts[0].toIntOrNull() ?: return hhmm
        val m = parts[1].toIntOrNull() ?: return hhmm
        val localTime = java.time.LocalTime.of(h.coerceIn(0, 23), m.coerceIn(0, 59))
        return isolateLtr(localTime.format(TIME_FMT_12H))
    }

    fun formatNumber(value: Double): String {
        return if (value % 1.0 == 0.0) value.toInt().toString() else String.format("%.1f", value)
    }

    private fun parseInstant(iso: String, fallbackMs: Long): Instant? {
        if (iso.isNotBlank()) {
            try {
                return Instant.parse(iso)
            } catch (_: Exception) {
                // Fallback to local save epoch
            }
        }
        return if (fallbackMs > 0L) Instant.ofEpochMilli(fallbackMs) else null
    }

    private fun safeZone(timezone: String): ZoneId {
        return try {
            ZoneId.of(timezone.ifBlank { DEFAULT_TIMEZONE })
        } catch (_: Exception) {
            ZoneId.of(DEFAULT_TIMEZONE)
        }
    }
}
