package dev.browser.app.store

import android.content.Context
import dev.browser.app.util.arr
import dev.browser.app.util.bool
import dev.browser.app.util.jsonOf
import dev.browser.app.util.long
import dev.browser.app.util.obj
import dev.browser.app.util.objects
import dev.browser.app.util.str
import org.json.JSONArray
import org.json.JSONObject
import java.time.DayOfWeek
import java.time.LocalDate
import java.time.LocalDateTime
import java.time.LocalTime
import java.time.ZoneId
import java.time.format.DateTimeFormatter

/** Tasks on dates. Stored as { "YYYY-MM-DD": [ { id, title, time, done } ] }. */
class CalendarStore(context: Context) {
    private val file = JsonFile(context, "calendar.json")
    private val root = file.load()
    private val tasks = root.obj("tasks") ?: JSONObject().also { root.put("tasks", it) }
    private var seq = root.long("seq", 100L)

    fun all(): JSONObject = JSONObject(tasks.toString())

    fun addTask(date: String, title: String, time: String): JSONObject {
        val list = tasks.arr(date)
        val task = jsonOf("id" to "t${++seq}", "title" to title, "time" to time, "done" to false, "notified" to false)
        list.put(task)
        tasks.put(date, list)
        root.put("seq", seq)
        file.save(root)
        return task
    }

    fun toggleTask(id: String): Boolean {
        var found = false
        for (date in tasks.keys()) {
            for (t in tasks.arr(date).objects()) {
                if (t.str("id") == id) {
                    t.put("done", !t.bool("done"))
                    found = true
                }
            }
        }
        if (found) file.save(root)
        return found
    }

    fun clearDone(): Int {
        var removed = 0
        for (date in tasks.keys()) {
            val list = tasks.arr(date)
            val kept = JSONArray()
            for (t in list.objects()) if (t.bool("done")) removed++ else kept.put(t)
            tasks.put(date, kept)
        }
        file.save(root)
        return removed
    }

    /** The tasks as an iCalendar file. */
    fun ics(): String {
        val out = ArrayList<String>()
        out += listOf("BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Browser//Calendar//EN", "CALSCALE:GREGORIAN")
        val dates = tasks.keys().asSequence().sorted()
        for (date in dates) {
            val compact = date.replace("-", "")
            for (t in tasks.arr(date).objects()) {
                val time = t.str("time")
                val start = if (time.isNotBlank()) "${compact}T${time.replace(":", "")}00" else compact
                out += listOf(
                    "BEGIN:VEVENT",
                    "UID:${t.str("id")}@browser.local",
                    if (time.isNotBlank()) "DTSTART:$start" else "DTSTART;VALUE=DATE:$start",
                    "SUMMARY:${t.str("title").replace(",", "\\,").replace(";", "\\;")}",
                    "STATUS:${if (t.bool("done")) "COMPLETED" else "CONFIRMED"}",
                    "END:VEVENT"
                )
            }
        }
        out += "END:VCALENDAR"
        return out.joinToString("\r\n")
    }

    /** Calendar tasks whose time has come and that have not been notified yet. */
    fun dueTasks(now: LocalDateTime = LocalDateTime.now()): List<JSONObject> {
        val due = ArrayList<JSONObject>()
        val today = now.toLocalDate()
        val timeNow = now.toLocalTime()
        for (date in tasks.keys()) {
            val d = runCatching { LocalDate.parse(date) }.getOrNull() ?: continue
            if (d.isAfter(today)) continue
            for (t in tasks.arr(date).objects()) {
                if (t.bool("notified")) continue
                if (t.bool("done")) continue
                val taskTime = runCatching { LocalTime.parse(t.str("time")) }.getOrNull() ?: continue
                if (taskTime.isBefore(timeNow) || taskTime.equals(timeNow)) {
                    due.add(t)
                }
            }
        }
        return due
    }

    /** Mark a schedule task as notified so it does not repeat. */
    fun markNotified(id: String) {
        for (date in tasks.keys()) {
            for (t in tasks.arr(date).objects()) {
                if (t.str("id") == id) {
                    t.put("notified", true)
                    file.save(root)
                    return
                }
            }
        }
    }

    fun flush() = file.flush()
}

/**
 * Alarms. Each alarm rings at a time of day: once, on weekdays, or weekly on the day it was made.
 * [lastRung] is the date it last rang, so it rings once a day at most; [snoozeUntil] holds a
 * snoozed alarm until its new time comes.
 */
class AlarmStore private constructor(context: Context) {
    private val file = JsonFile(context, "alarms.json")
    private val root = file.load()
    private val items = root.arr("items")
    private var seq = root.long("seq", 10L)

    fun all(): List<JSONObject> = items.objects().sortedBy { it.str("time") }

    fun byId(id: String): JSONObject? = items.objects().firstOrNull { it.str("id") == id }

    fun add(time: String, label: String, rec: String = "Once"): JSONObject {
        val alarm = jsonOf(
            "id" to "a${++seq}",
            "time" to time,
            "label" to label.ifBlank { "Alarm" },
            "rec" to rec,
            "on" to true,
            "dow" to LocalDate.now().dayOfWeek.value % 7,
            "lastRung" to "",
            "snoozeUntil" to 0L
        )
        items.put(alarm)
        root.put("seq", seq)
        file.save(root)
        return alarm
    }

    fun toggle(id: String): Boolean {
        val a = byId(id) ?: return false
        a.put("on", !a.bool("on"))
        if (!a.bool("on")) a.put("snoozeUntil", 0L)
        file.save(root)
        return true
    }

    fun snooze(id: String, minutes: Int) {
        val a = byId(id) ?: return
        a.put("snoozeUntil", System.currentTimeMillis() + minutes * 60_000L)
        a.put("lastRung", "")
        a.put("on", true)
        file.save(root)
    }

    /** After Dismiss: a one-time alarm is switched off, a repeating one waits for its next day. */
    fun dismiss(id: String) {
        val a = byId(id) ?: return
        a.put("snoozeUntil", 0L)
        a.put("lastRung", LocalDate.now().toString())
        if (a.str("rec") == "Once") a.put("on", false)
        file.save(root)
    }

    /** The alarm has rung: it waits for its next day, and a one-time alarm is done. */
    fun markRung(id: String) {
        val a = byId(id) ?: return
        a.put("snoozeUntil", 0L)
        a.put("lastRung", LocalDate.now().toString())
        if (a.str("rec") == "Once") a.put("on", false)
        file.save(root)
        file.flush()
    }

    /** Alarms whose time has come and that have not rung today. */
    fun due(now: LocalDateTime = LocalDateTime.now()): List<JSONObject> =
        items.objects().filter { a -> a.bool("on") && isDue(a, now) }

    /** Alarms whose time passed before the app was opened today. */
    fun missed(now: LocalDateTime = LocalDateTime.now()): List<JSONObject> =
        items.objects().filter { a ->
            a.bool("on") && a.long("snoozeUntil") == 0L && a.str("lastRung") != now.toLocalDate().toString() &&
                runCatching { LocalTime.parse(a.str("time")) < now.toLocalTime() }.getOrDefault(false) &&
                occursOn(a, now.toLocalDate())
        }

    /** The next moment any switched-on alarm is due, as a clock time and the alarm's id. */
    fun next(now: LocalDateTime = LocalDateTime.now()): Pair<String, Long>? =
        items.objects().filter { it.bool("on") }.mapNotNull { a -> nextAt(a, now)?.let { a.str("id") to it } }
            .minByOrNull { it.second }

    private fun nextAt(a: JSONObject, now: LocalDateTime): Long? {
        val snooze = a.long("snoozeUntil")
        if (snooze > System.currentTimeMillis()) return snooze
        val time = runCatching { LocalTime.parse(a.str("time")) }.getOrNull() ?: return null
        for (d in 0..7) {
            val date = now.toLocalDate().plusDays(d.toLong())
            if (a.str("lastRung") == date.toString() || !occursOn(a, date)) continue
            val at = date.atTime(time)
            if (at.isAfter(now)) return at.atZone(ZoneId.systemDefault()).toInstant().toEpochMilli()
        }
        return null
    }

    private fun isDue(a: JSONObject, now: LocalDateTime): Boolean {
        val snooze = a.long("snoozeUntil")
        if (snooze > 0L) return System.currentTimeMillis() >= snooze
        if (a.str("lastRung") == now.toLocalDate().toString()) return false
        if (!occursOn(a, now.toLocalDate())) return false
        val time = runCatching { LocalTime.parse(a.str("time")) }.getOrNull() ?: return false
        return time <= now.toLocalTime()
    }

    private fun occursOn(a: JSONObject, date: LocalDate): Boolean = when (a.str("rec")) {
        "Weekdays" -> date.dayOfWeek != DayOfWeek.SATURDAY && date.dayOfWeek != DayOfWeek.SUNDAY
        "Weekly" -> date.dayOfWeek.value % 7 == a.optInt("dow", date.dayOfWeek.value % 7)
        else -> true
    }

    /** Marks alarms as announced, so the missed-alarm banner shows once a day. */
    fun acknowledge(list: List<JSONObject>) {
        val today = LocalDate.now().toString()
        for (a in list) a.put("lastRung", today)
        if (list.isNotEmpty()) file.save(root)
    }

    fun flush() = file.flush()

    companion object {
        val TIME: DateTimeFormatter = DateTimeFormatter.ofPattern("HH:mm")

        @Volatile
        private var instance: AlarmStore? = null

        /** One store per process: the alarm receiver marks alarms as rung in the same data. */
        fun get(context: Context): AlarmStore = instance ?: synchronized(this) {
            instance ?: AlarmStore(context.applicationContext).also { instance = it }
        }
    }
}
