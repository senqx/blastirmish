package senqx.blastirmish;

import android.content.Context;
import android.net.nsd.NsdManager;
import android.net.nsd.NsdServiceInfo;
import android.os.SystemClock;
import java.net.Inet4Address;
import java.nio.charset.StandardCharsets;
import java.util.Map;
import java.util.concurrent.*;
import org.json.JSONObject;

// DNS-SD complements broadcast discovery on Android. Older Android releases
// permit only one service resolution at a time, so resolve in discovery order.
final class LobbyServices {
    private static final String TYPE = "_blastirmish._tcp.";
    private final NsdManager nsd;
    private NsdManager.RegistrationListener registration;
    private String published;
    LobbyServices(Context context) { nsd = (NsdManager)context.getSystemService(Context.NSD_SERVICE); }

    synchronized void publish(JSONObject room) {
        String next = room == null ? null : room.toString();
        if (java.util.Objects.equals(next, published)) return;
        if (registration != null) {
            try { nsd.unregisterService(registration); } catch (RuntimeException ignored) {}
            registration = null;
        }
        published = next;
        if (room == null) return;
        NsdServiceInfo info = new NsdServiceInfo();
        info.setServiceType(TYPE);
        info.setServiceName("Blastirmish-" + room.optString("id"));
        info.setPort(room.optInt("port"));
        for (String key : new String[]{"name","mode","version","players"}) info.setAttribute(key,room.optString(key));
        registration = new NsdManager.RegistrationListener() {
            public void onRegistrationFailed(NsdServiceInfo s,int code) {
                synchronized (LobbyServices.this) {
                    if (registration == this) { registration = null; published = null; }
                }
            }
            public void onServiceRegistered(NsdServiceInfo s) {}
            public void onServiceUnregistered(NsdServiceInfo s) {}
            public void onUnregistrationFailed(NsdServiceInfo s,int code) {}
        };
        try { nsd.registerService(info,NsdManager.PROTOCOL_DNS_SD,registration); }
        catch (RuntimeException e) { registration = null; published = null; }
    }

    @SuppressWarnings("deprecation")
    void scan(Map<String,JSONObject> found, long until) {
        BlockingQueue<NsdServiceInfo> queue = new LinkedBlockingQueue<>(64);
        NsdManager.DiscoveryListener searches = new NsdManager.DiscoveryListener() {
            public void onServiceFound(NsdServiceInfo info) { if (TYPE.equals(info.getServiceType())) queue.offer(info); }
            public void onServiceLost(NsdServiceInfo info) { queue.removeIf(s -> s.getServiceName().equals(info.getServiceName())); }
            public void onDiscoveryStarted(String type) {}
            public void onDiscoveryStopped(String type) {}
            public void onStartDiscoveryFailed(String type,int code) {}
            public void onStopDiscoveryFailed(String type,int code) {}
        };
        try {
            nsd.discoverServices(TYPE,NsdManager.PROTOCOL_DNS_SD,searches);
            while (SystemClock.elapsedRealtime() < until) {
                NsdServiceInfo entry = queue.poll(until-SystemClock.elapsedRealtime(),TimeUnit.MILLISECONDS);
                if (entry == null) break;
                CompletableFuture<NsdServiceInfo> result = new CompletableFuture<>();
                nsd.resolveService(entry,new NsdManager.ResolveListener(){
                    public void onServiceResolved(NsdServiceInfo s) { result.complete(s); }
                    public void onResolveFailed(NsdServiceInfo s,int code) { result.complete(null); }
                });
                NsdServiceInfo resolved = result.get(Math.max(1,until-SystemClock.elapsedRealtime()),TimeUnit.MILLISECONDS);
                if (resolved == null || !(resolved.getHost() instanceof Inet4Address)) continue;
                String url = "http://"+resolved.getHost().getHostAddress()+":"+resolved.getPort();
                JSONObject room = new JSONObject();
                for (Map.Entry<String,byte[]> attr : resolved.getAttributes().entrySet())
                    room.put(attr.getKey(),new String(attr.getValue(),StandardCharsets.UTF_8));
                if (room.optInt("players")>0 && room.optInt("players")<4 && room.has("name")) found.put(url,room.put("url",url));
            }
        } catch (InterruptedException e) { Thread.currentThread().interrupt(); }
        catch (Exception ignored) { /* UDP may still have found rooms. */ }
        finally { try { nsd.stopServiceDiscovery(searches); } catch (RuntimeException ignored) {} }
    }
}
