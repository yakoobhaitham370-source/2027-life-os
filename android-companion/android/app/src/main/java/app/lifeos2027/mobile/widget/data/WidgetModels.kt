package app.lifeos2027.mobile.widget.data

data class WidgetTask(
    val id: String,
    val title: String,
    val dueDate: String,
    val startTime: String,
    val endTime: String,
    val priority: String,
    val completed: Boolean,
    val isMit: Boolean,
    val overdue: Boolean,
)

data class WidgetHabit(
    val id: String,
    val title: String,
    val type: String, // "boolean" | "numeric"
    val value: Double,
    val targetValue: Double,
    val unit: String,
    val completed: Boolean,
    val streak: Int,
    val neverMissTwice: Boolean,
    val color: String,
)

data class WidgetQ1Goal(
    val cellId: String,
    val title: String,
    val pillarTitle: String,
    val color: String,
    val progressPct: Int,
)

data class WidgetQ1(
    val label: String,
    val goals: List<WidgetQ1Goal>,
)

data class WidgetStats(
    val tasksDone: Int,
    val tasksTotal: Int,
    val habitsDone: Int,
    val habitsTotal: Int,
)

data class WidgetSnapshot(
    val date: String,
    val theme: String, // "light" | "dark" | "sepia"
    val timezone: String,
    val mits: List<WidgetTask>,
    val tasks: List<WidgetTask>,
    val habits: List<WidgetHabit>,
    val q1: WidgetQ1,
    val stats: WidgetStats,
    val updatedAt: String,
    val savedAtEpochMs: Long,
    val pendingActionsCount: Int = 0,
) {
    val isEmpty: Boolean
        get() = updatedAt.isBlank() && mits.isEmpty() && tasks.isEmpty() && habits.isEmpty()
}

data class PendingWidgetAction(
    val action: String,
    val habitId: String,
    val date: String,
    val timestamp: Long,
)
