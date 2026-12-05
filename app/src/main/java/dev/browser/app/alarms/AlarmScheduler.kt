package dev.browser.app.alarms

import android.app.AlarmManager
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.media.AudioAttributes
import android.media.RingtoneManager
import android.os.Build
import androidx.core.app.NotificationCompat
import dev.browser.app.MainActivity
import dev.browser.app.store.AlarmStore
import dev.browser.app.store.Settings
import dev.browser.app.util.str

/**
 * Alarms when the app is closed. The next alarm is handed to the system's AlarmManager; when it
 * fires, AlarmReceiver rings it as a notification. While the app is open, MainActivity checks the
 * alarms itself every second and rings them in the app.
 */
object AlarmScheduler {
    const val ACTION_FIRE = "dev.browser.app.ALARM_FIRE"
    const val ACTION_SNOOZE = "dev.browser.app.ALARM_SNOOZE"
    const val ACTION_DISMISS = "dev.browser.app.ALARM_DISMISS"
    private const val CHANNEL_SOUND = "alarms"
    private const val CHANNEL_SILENT = "alarms_silent"
    private const val NOTIF_ID = 4301

    /** Hands the next alarm to the system (or takes it back when alarms should not run in the background). */
    fun sync(ctx: Context) {
        val am = ctx.getSystemService(AlarmManager::class.java) ?: return
        val pending = PendingIntent.getBroadcast(
            ctx, 1, Intent(ctx, AlarmReceiver::class.java).setAction(ACTION_FIRE),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
        runCatching { am.cancel(pending) }
        if (!Settings.get(ctx).bool("alarms.background")) return
        val next = AlarmStore.get(ctx).next() ?: return
        val at = next.second
        val fire = PendingIntent.getBroadcast(
            ctx, 1, Intent(ctx, AlarmReceiver::class.java).setAction(ACTION_FIRE).putExtra("id", next.first),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
        runCatching {
            if (Build.VERSION.SDK_INT < 31 || am.canScheduleExactAlarms()) {
                am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, fire)
            } else {
                am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, fire)
            }
        }
    }

    /** Called when the system says an alarm's time has come. */
    fun fire(ctx: Context, id: String) {
        val store = AlarmStore.get(ctx)
        val alarm = store.byId(id) ?: return
        val open = MainActivity.instance
        if (open != null && !open.isFinishing) {
            open.onAlarmDue(id)     // the app shows its own alarm dialog
            return
        }
        store.markRung(id)
        notify(ctx, alarm.str("label"), alarm.str("time"), id, Settings.get(ctx).str("alarms.sound") == "default")
        sync(ctx)
    }

    fun snooze(ctx: Context, id: String) {
        AlarmStore.get(ctx).snooze(id, Settings.get(ctx).int("alarms.snooze").coerceIn(1, 60))
        cancel(ctx)
        MainActivity.instance?.onAlarmStateChanged()
        sync(ctx)
    }

    fun dismiss(ctx: Context, id: String) {
        AlarmStore.get(ctx).dismiss(id)
        cancel(ctx)
        MainActivity.instance?.onAlarmStateChanged()
        sync(ctx)
    }

    fun cancel(ctx: Context) {
        runCatching { ctx.getSystemService(NotificationManager::class.java)?.cancel(NOTIF_ID) }
    }

    internal fun notify(ctx: Context, label: String, time: String, id: String, sound: Boolean, notifId: Int = NOTIF_ID) {
        val channel = if (sound) CHANNEL_SOUND else CHANNEL_SILENT
        val nm = ctx.getSystemService(NotificationManager::class.java) ?: return
        if (Build.VERSION.SDK_INT >= 26) {
            if (nm.getNotificationChannel(channel) == null) {
                val ch = NotificationChannel(channel, "Alarms", NotificationManager.IMPORTANCE_HIGH)
                if (sound) {
                    val uri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM)
                        ?: RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION)
                    val attrs = AudioAttributes.Builder()
                        .setUsage(AudioAttributes.USAGE_ALARM)
                        .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                        .build()
                    ch.setSound(uri, attrs)
                }
                ch.enableVibration(true)
                ch.lockscreenVisibility = Notification.VISIBILITY_PUBLIC
                nm.createNotificationChannel(ch)
            }
        }
        val flags = PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        val open = PendingIntent.getActivity(
            ctx, 2, Intent(ctx, MainActivity::class.java).putExtra("alarm", id).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK), flags
        )
        val n = NotificationCompat.Builder(ctx, channel)
            .setSmallIcon(android.R.drawable.ic_lock_idle_alarm)
            .setContentTitle(label.ifBlank { "Alarm" })
            .setContentText(time)
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setCategory(NotificationCompat.CATEGORY_ALARM)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setAutoCancel(true)
            .setContentIntent(open)
            .addAction(0, "Snooze", PendingIntent.getBroadcast(ctx, 3, Intent(ctx, AlarmReceiver::class.java).setAction(ACTION_SNOOZE).putExtra("id", id), flags))
            .addAction(0, "Dismiss", PendingIntent.getBroadcast(ctx, 4, Intent(ctx, AlarmReceiver::class.java).setAction(ACTION_DISMISS).putExtra("id", id), flags))
            .build()
        runCatching { nm.notify(notifId, n) }
    }
}

/** Receives the system's alarm and the Snooze and Dismiss buttons. */
class AlarmReceiver : android.content.BroadcastReceiver() {
    override fun onReceive(ctx: Context, intent: Intent) {
        val id = intent.getStringExtra("id") ?: return
        when (intent.action) {
            AlarmScheduler.ACTION_FIRE -> AlarmScheduler.fire(ctx, id)
            AlarmScheduler.ACTION_SNOOZE -> AlarmScheduler.snooze(ctx, id)
            AlarmScheduler.ACTION_DISMISS -> AlarmScheduler.dismiss(ctx, id)
        }
    }
}

/** Alarms live in a file, so they are put back on the system's list after the phone restarts. */
class BootReceiver : android.content.BroadcastReceiver() {
    override fun onReceive(ctx: Context, intent: Intent) {
        if (intent.action == Intent.ACTION_BOOT_COMPLETED) AlarmScheduler.sync(ctx)
    }
}
