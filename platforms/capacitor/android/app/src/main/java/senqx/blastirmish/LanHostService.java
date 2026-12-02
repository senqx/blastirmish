package senqx.blastirmish;

import android.app.*;
import android.content.Intent;
import android.os.Build;
import android.os.IBinder;

/** Keep the hosting process important to Android while a LAN room is open. */
public final class LanHostService extends Service {
    private static final String CHANNEL = "lan-room";
    @Override public int onStartCommand(Intent intent, int flags, int startId) {
        Notification.Builder builder;
        if (Build.VERSION.SDK_INT >= 26) {
            getSystemService(NotificationManager.class).createNotificationChannel(
                new NotificationChannel(CHANNEL, "LAN hosting", NotificationManager.IMPORTANCE_LOW));
            builder = new Notification.Builder(this, CHANNEL);
        } else builder = new Notification.Builder(this);
        Intent open = getPackageManager().getLaunchIntentForPackage(getPackageName());
        builder.setSmallIcon(R.mipmap.ic_launcher).setContentTitle("Blastirmish LAN room")
            .setContentText("Hosting on Wi-Fi · tap to return").setOngoing(true)
            .setContentIntent(PendingIntent.getActivity(this, 0, open,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE));
        startForeground(37088, builder.build());
        return START_NOT_STICKY; // A killed process cannot reconstruct its live arena.
    }
    @Override public IBinder onBind(Intent intent) { return null; }
}
