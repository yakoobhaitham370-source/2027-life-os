package app.lifeos2027.mobile.widget.data

import android.content.Context
import android.content.SharedPreferences
import app.lifeos2027.mobile.widget.util.BidiText
import org.json.JSONArray
import org.json.JSONObject
import kotlin.math.min

/**
 * Thread-safe SharedPreferences cache for compact PWA snapshots and queued widget actions.
 * Refuses oversized payloads (>256 KB) and strips any unexpected credential keys.
 */
object WidgetSnapshotStore {
    private const val PREFS_NAME = "lifeos_2027_widgets"
    private const val KEY_SNAPSHOT_JSON = "snapshot_json"
    private const val KEY_SAVED_AT_MS = "saved_at_ms"
    private const val KEY_PENDING_ACTIONS = "pending_widget_actions"
    private const val MAX_SNAPSHOT_BYTES = 256 * 1024

    private val FORBIDDEN_KEYS = setOf("secretKey", "apiUrl", "_meta", "GEMINI_API_KEY")

    private fun prefs(context: Context): SharedPreferences =
        context.applicationContext.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)

    @Synchronized
    fun saveSnapshotJson(context: Context, rawJson: String): Boolean {
        if (rawJson.isBlank() || rawJson.toByteArray(Charsets.UTF_8).size > MAX_SNAPSHOT_BYTES) {
            return false
        }
        return try {
            val obj = JSONObject(rawJson)
            FORBIDDEN_KEYS.forEach { obj.remove(it) }
            val nowMs = System.currentTimeMillis()
            prefs(context).edit()
                .putString(KEY_SNAPSHOT_JSON, obj.toString())
                .putLong(KEY_SAVED_AT_MS, nowMs)
                .apply()
            true
        } catch (_: Exception) {
            false
        }
    }

    @Synchronized
    fun loadSnapshot(context: Context): WidgetSnapshot {
        val p = prefs(context)
        val raw = p.getString(KEY_SNAPSHOT_JSON, null)
        val savedAtMs = p.getLong(KEY_SAVED_AT_MS, 0L)
        val pendingCount = readPendingArray(p).length()

        if (raw.isNullOrBlank()) {
            return emptySnapshot(pendingCount)
        }

        return try {
            val obj = JSONObject(raw)
            val date = obj.optString("date", BidiText.todayInZone())
            val theme = obj.optString("theme", "adaptive").ifBlank { "adaptive" }
            val timezone = obj.optString("timezone", BidiText.DEFAULT_TIMEZONE)
                .ifBlank { BidiText.DEFAULT_TIMEZONE }
            val updatedAt = obj.optString("updatedAt", "")

            val mits = parseTaskList(obj.optJSONArray("mits"), defaultMit = true, limit = 3)
            val tasks = parseTaskList(obj.optJSONArray("tasks"), defaultMit = false, limit = 12)
            val habits = parseHabitList(obj.optJSONArray("habits"), limit = 12)

            val q1Obj = obj.optJSONObject("q1")
            val q1Label = q1Obj?.optString("label", "Q1 2027 · Jan–Mar") ?: "Q1 2027 · Jan–Mar"
            val q1Goals = parseQ1Goals(q1Obj?.optJSONArray("goals"))

            val statsObj = obj.optJSONObject("stats")
            val stats = WidgetStats(
                tasksDone = statsObj?.optInt("tasksDone", 0) ?: 0,
                tasksTotal = statsObj?.optInt("tasksTotal", mits.size + tasks.size) ?: (mits.size + tasks.size),
                habitsDone = statsObj?.optInt("habitsDone", habits.count { it.completed }) ?: habits.count { it.completed },
                habitsTotal = statsObj?.optInt("habitsTotal", habits.size) ?: habits.size,
            )

            WidgetSnapshot(
                date = date,
                theme = theme,
                timezone = timezone,
                mits = mits,
                tasks = tasks,
                habits = habits,
                q1 = WidgetQ1(label = q1Label, goals = q1Goals),
                stats = stats,
                updatedAt = updatedAt,
                savedAtEpochMs = savedAtMs,
                pendingActionsCount = pendingCount,
            )
        } catch (_: Exception) {
            emptySnapshot(pendingCount)
        }
    }

    /**
     * Optimistically flips a habit in the cached snapshot and queues a replay action
     * so the WebView bridge commits it to the authoritative PWA store + Sheets sync.
     */
    @Synchronized
    fun queueHabitToggle(context: Context, habitId: String): Boolean {
        if (habitId.isBlank()) return false
        val p = prefs(context)
        val raw = p.getString(KEY_SNAPSHOT_JSON, null) ?: return false

        return try {
            val obj = JSONObject(raw)
            val habitsArr = obj.optJSONArray("habits") ?: return false
            val targetDate = obj.optString("date", BidiText.todayInZone())
            var updated = false
            var doneCount = 0

            for (i in 0 until habitsArr.length()) {
                val h = habitsArr.optJSONObject(i) ?: continue
                if (h.optString("id") == habitId) {
                    val isNumeric = h.optString("type") == "numeric"
                    val target = h.optDouble("targetValue", 1.0).coerceAtLeast(1.0)
                    val curVal = h.optDouble("value", 0.0)
                    val wasDone = h.optBoolean("completed", false)
                    val nextVal = if (isNumeric) {
                        if (wasDone) 0.0 else min(target, curVal + 1.0)
                    } else {
                        if (wasDone) 0.0 else 1.0
                    }
                    val nextDone = if (isNumeric) nextVal >= target else nextVal >= 1.0
                    h.put("value", nextVal)
                    h.put("completed", nextDone)
                    if (nextDone) h.put("neverMissTwice", false)
                    updated = true
                }
                if (h.optBoolean("completed", false)) doneCount++
            }

            if (!updated) return false

            val stats = obj.optJSONObject("stats") ?: JSONObject().also { obj.put("stats", it) }
            stats.put("habitsDone", doneCount)

            val pending = readPendingArray(p)
            val actionObj = JSONObject()
                .put("action", "toggleHabit")
                .put("habitId", habitId)
                .put("date", targetDate)
                .put("timestamp", System.currentTimeMillis())
            pending.put(actionObj)

            p.edit()
                .putString(KEY_SNAPSHOT_JSON, obj.toString())
                .putString(KEY_PENDING_ACTIONS, pending.toString())
                .apply()
            true
        } catch (_: Exception) {
            false
        }
    }

    @Synchronized
    fun consumePendingActionsJson(context: Context): String {
        val p = prefs(context)
        val raw = p.getString(KEY_PENDING_ACTIONS, null)
        if (raw.isNullOrBlank()) return "[]"
        p.edit().remove(KEY_PENDING_ACTIONS).apply()
        return raw
    }

    @Synchronized
    fun getWidgetTheme(context: Context): String {
        return loadSnapshot(context).theme
    }

    private fun readPendingArray(p: SharedPreferences): JSONArray {
        val raw = p.getString(KEY_PENDING_ACTIONS, null) ?: return JSONArray()
        return try {
            JSONArray(raw)
        } catch (_: Exception) {
            JSONArray()
        }
    }

    private fun parseTaskList(arr: JSONArray?, defaultMit: Boolean, limit: Int): List<WidgetTask> {
        if (arr == null) return emptyList()
        val out = mutableListOf<WidgetTask>()
        val max = min(arr.length(), limit)
        for (i in 0 until max) {
            val o = arr.optJSONObject(i) ?: continue
            val title = o.optString("title", "").trim()
            if (title.isEmpty()) continue
            out.add(
                WidgetTask(
                    id = o.optString("id", "task_$i"),
                    title = title,
                    dueDate = o.optString("dueDate", ""),
                    startTime = o.optString("startTime", ""),
                    endTime = o.optString("endTime", ""),
                    priority = o.optString("priority", "medium"),
                    completed = o.optBoolean("completed", false),
                    isMit = o.optBoolean("isMit", defaultMit),
                    overdue = o.optBoolean("overdue", false),
                )
            )
        }
        return out
    }

    private fun parseHabitList(arr: JSONArray?, limit: Int): List<WidgetHabit> {
        if (arr == null) return emptyList()
        val out = mutableListOf<WidgetHabit>()
        val max = min(arr.length(), limit)
        for (i in 0 until max) {
            val o = arr.optJSONObject(i) ?: continue
            val title = o.optString("title", "").trim()
            if (title.isEmpty()) continue
            out.add(
                WidgetHabit(
                    id = o.optString("id", "habit_$i"),
                    title = title,
                    type = o.optString("type", "boolean"),
                    value = o.optDouble("value", 0.0),
                    targetValue = o.optDouble("targetValue", 1.0).coerceAtLeast(1.0),
                    unit = o.optString("unit", ""),
                    completed = o.optBoolean("completed", false),
                    streak = o.optInt("streak", 0).coerceAtLeast(0),
                    neverMissTwice = o.optBoolean("neverMissTwice", false),
                    color = o.optString("color", "#059669"),
                )
            )
        }
        return out
    }

    private fun parseQ1Goals(arr: JSONArray?): List<WidgetQ1Goal> {
        if (arr == null) return emptyList()
        val out = mutableListOf<WidgetQ1Goal>()
        val max = min(arr.length(), 3)
        for (i in 0 until max) {
            val o = arr.optJSONObject(i) ?: continue
            out.add(
                WidgetQ1Goal(
                    cellId = o.optString("cellId", "goal_$i"),
                    title = o.optString("title", "Goal"),
                    pillarTitle = o.optString("pillarTitle", "Mandala"),
                    color = o.optString("color", "#059669"),
                    progressPct = o.optInt("progressPct", 0).coerceIn(0, 100),
                )
            )
        }
        return out
    }

    private fun emptySnapshot(pendingCount: Int) = WidgetSnapshot(
        date = BidiText.todayInZone(),
        theme = "adaptive",
        timezone = BidiText.DEFAULT_TIMEZONE,
        mits = emptyList(),
        tasks = emptyList(),
        habits = emptyList(),
        q1 = WidgetQ1("Q1 2027 · Jan–Mar", emptyList()),
        stats = WidgetStats(0, 0, 0, 0),
        updatedAt = "",
        savedAtEpochMs = 0L,
        pendingActionsCount = pendingCount,
    )
}
