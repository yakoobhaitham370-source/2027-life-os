package app.lifeos2027.mobile.widget.theme

import androidx.compose.ui.graphics.Color
import androidx.glance.color.ColorProvider as DayNightColorProvider
import androidx.glance.unit.ColorProvider

/**
 * Flat Swiss Precision palettes matching styles.css (Light / Dark / Warm Sepia).
 */
data class WidgetPalette(
    val canvas: ColorProvider,
    val surface: ColorProvider,
    val subtle: ColorProvider,
    val border: ColorProvider,
    val textPrimary: ColorProvider,
    val textMuted: ColorProvider,
    val accent: ColorProvider,
    val accentSoft: ColorProvider,
    val accentText: ColorProvider,
    val warning: ColorProvider,
    val warningSoft: ColorProvider,
    val danger: ColorProvider,
    val onAccent: ColorProvider,
)

object WidgetColors {
    private val Light = WidgetPalette(
        canvas = ColorProvider(Color(0xFFFAFAFA)),
        surface = ColorProvider(Color(0xFFFFFFFF)),
        subtle = ColorProvider(Color(0xFFF4F4F5)),
        border = ColorProvider(Color(0xFFE4E4E7)),
        textPrimary = ColorProvider(Color(0xFF09090B)),
        textMuted = ColorProvider(Color(0xFF52525B)),
        accent = ColorProvider(Color(0xFF059669)),
        accentSoft = ColorProvider(Color(0xFFE6F5F0)),
        accentText = ColorProvider(Color(0xFF047857)),
        warning = ColorProvider(Color(0xFFD97706)),
        warningSoft = ColorProvider(Color(0xFFFEF3C7)),
        danger = ColorProvider(Color(0xFFDC2626)),
        onAccent = ColorProvider(Color(0xFFFFFFFF)),
    )

    private val Dark = WidgetPalette(
        canvas = ColorProvider(Color(0xFF09090B)),
        surface = ColorProvider(Color(0xFF111113)),
        subtle = ColorProvider(Color(0xFF18181B)),
        border = ColorProvider(Color(0xFF27272A)),
        textPrimary = ColorProvider(Color(0xFFFAFAFA)),
        textMuted = ColorProvider(Color(0xFFA1A1AA)),
        accent = ColorProvider(Color(0xFF10B981)),
        accentSoft = ColorProvider(Color(0xFF0D2B22)),
        accentText = ColorProvider(Color(0xFF34D399)),
        warning = ColorProvider(Color(0xFFF59E0B)),
        warningSoft = ColorProvider(Color(0xFF2C2108)),
        danger = ColorProvider(Color(0xFFEF4444)),
        onAccent = ColorProvider(Color(0xFF052E16)),
    )

    private val Sepia = WidgetPalette(
        canvas = ColorProvider(Color(0xFFF5EFE6)),
        surface = ColorProvider(Color(0xFFFBF8F3)),
        subtle = ColorProvider(Color(0xFFEDE4D6)),
        border = ColorProvider(Color(0xFFDDD1C0)),
        textPrimary = ColorProvider(Color(0xFF2C2219)),
        textMuted = ColorProvider(Color(0xFF6B5B4B)),
        accent = ColorProvider(Color(0xFF0F766E)),
        accentSoft = ColorProvider(Color(0xFFE3EFED)),
        accentText = ColorProvider(Color(0xFF115E59)),
        warning = ColorProvider(Color(0xFFB45309)),
        warningSoft = ColorProvider(Color(0xFFF5E6D0)),
        danger = ColorProvider(Color(0xFFB91C1C)),
        onAccent = ColorProvider(Color(0xFFFFFFFF)),
    )

    private val Adaptive = WidgetPalette(
        canvas = DayNightColorProvider(day = Color(0xFFFAFAFA), night = Color(0xFF09090B)),
        surface = DayNightColorProvider(day = Color(0xFFFFFFFF), night = Color(0xFF111113)),
        subtle = DayNightColorProvider(day = Color(0xFFF4F4F5), night = Color(0xFF18181B)),
        border = DayNightColorProvider(day = Color(0xFFE4E4E7), night = Color(0xFF27272A)),
        textPrimary = DayNightColorProvider(day = Color(0xFF09090B), night = Color(0xFFFAFAFA)),
        textMuted = DayNightColorProvider(day = Color(0xFF52525B), night = Color(0xFFA1A1AA)),
        accent = DayNightColorProvider(day = Color(0xFF059669), night = Color(0xFF10B981)),
        accentSoft = DayNightColorProvider(day = Color(0xFFE6F5F0), night = Color(0xFF0D2B22)),
        accentText = DayNightColorProvider(day = Color(0xFF047857), night = Color(0xFF34D399)),
        warning = DayNightColorProvider(day = Color(0xFFD97706), night = Color(0xFFF59E0B)),
        warningSoft = DayNightColorProvider(day = Color(0xFFFEF3C7), night = Color(0xFF2C2108)),
        danger = DayNightColorProvider(day = Color(0xFFDC2626), night = Color(0xFFEF4444)),
        onAccent = DayNightColorProvider(day = Color(0xFFFFFFFF), night = Color(0xFF052E16)),
    )

    fun forTheme(theme: String): WidgetPalette = when (theme.lowercase()) {
        "light" -> Light
        "dark" -> Dark
        "sepia" -> Sepia
        else -> Adaptive
    }

    fun parseHexOrDefault(hex: String, fallback: Color): Color {
        return try {
            val cleaned = hex.trim()
            if (cleaned.matches(Regex("^#[0-9A-Fa-f]{6}$"))) {
                Color(android.graphics.Color.parseColor(cleaned))
            } else {
                fallback
            }
        } catch (_: Exception) {
            fallback
        }
    }
}
