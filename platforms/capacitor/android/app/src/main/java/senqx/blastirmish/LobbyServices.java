package senqx.blastirmish;

import android.content.Context;
import android.net.nsd.NsdManager;
import android.net.nsd.NsdServiceInfo;
import android.net.Network;
import android.os.Build;
import java.net.Inet4Address;
import java.nio.charset.StandardCharsets;
import java.util.Map;
import java.util.HashSet;
import java.util.Set;
import org.json.JSONObject;

// DNS-SD complements broadcast discovery on Android. Older Android releases
// permit only one service resolution at a time, so resolve in discovery order.
final class LobbyServices {
    private static final String TYPE = "_blastirmish._tcp.";
    private final NsdManager nsd;
    private NsdManager.RegistrationListener registration;
    private String published;
    LobbyServices(Context context) { nsd = (NsdManager)context.getSystemService(Context.NSD_SERVICE); }

    synchronized void publish(JSONObject room, Network network) {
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
        if (Build.VERSION.SDK_INT >= 33) info.setNetwork(network);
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

    // Keep one browse operation alive while Connect is open. Stop/start polling
    // can repeatedly cancel the very first mDNS reply on a power-saving phone.
    private Browser browser;
    synchronized void watch(Network network) {
        if (browser != null && browser.network.equals(network)) return;
        stop();
        Browser b = new Browser(network);
        browser = b;
        try {
            if (Build.VERSION.SDK_INT >= 33)
                nsd.discoverServices(TYPE,NsdManager.PROTOCOL_DNS_SD,network,Runnable::run,b);
            else nsd.discoverServices(TYPE,NsdManager.PROTOCOL_DNS_SD,b);
        } catch (RuntimeException ignored) { stop(); }
    }
    synchronized void collect(Map<String,JSONObject> found) {
        if (browser == null) return;
        for (JSONObject r : browser.rooms.values()) found.putIfAbsent(r.optString("url"),r);
        // A transient resolve failure should not hide a service until it is re-advertised.
        for (String name : browser.retry) {
            NsdServiceInfo entry = browser.live.get(name);
            if (entry != null) browser.queue.add(entry);
        }
        browser.retry.clear();
        browser.next();
    }
    synchronized void stop() {
        Browser old=browser;
        browser=null;
        if(old != null) try { nsd.stopServiceDiscovery(old); } catch(RuntimeException ignored) {}
    }
    @SuppressWarnings("deprecation")
    private final class Browser implements NsdManager.DiscoveryListener {
        final Network network;
        final Map<String,JSONObject> rooms=new java.util.LinkedHashMap<>();
        final Map<String,NsdServiceInfo> live=new java.util.HashMap<>();
        final java.util.ArrayDeque<NsdServiceInfo> queue=new java.util.ArrayDeque<>();
        final Set<String> retry = new HashSet<>();
        boolean resolving;
        Browser(Network network) { this.network=network; }
        public void onServiceFound(NsdServiceInfo info) {
            synchronized(LobbyServices.this) {
                String type = info.getServiceType();
                if(browser!=this || live.size()>=64 || live.containsKey(info.getServiceName())
                    || !(TYPE.equalsIgnoreCase(type) || "_blastirmish._tcp".equalsIgnoreCase(type))) return;
                live.put(info.getServiceName(),info); queue.add(info); next();
            }
        }
        public void onServiceLost(NsdServiceInfo info) {
            synchronized(LobbyServices.this) { live.remove(info.getServiceName()); retry.remove(info.getServiceName()); rooms.remove(info.getServiceName()); }
        }
        void next() {
            if(browser!=this || resolving) return;
            NsdServiceInfo entry=queue.poll();
            if(entry==null) return;
            if(live.get(entry.getServiceName())!=entry) {next();return;}
            resolving=true;
            try {
                nsd.resolveService(entry,new NsdManager.ResolveListener(){
                    public void onServiceResolved(NsdServiceInfo s) {done(entry,s);}
                    public void onResolveFailed(NsdServiceInfo s,int code) {done(entry,null);}
                });
            } catch(RuntimeException ignored) {done(entry,null);}
        }
        void done(NsdServiceInfo entry,NsdServiceInfo result) {
            synchronized(LobbyServices.this) {
                if(browser!=this) return;
                if(result!=null && live.get(entry.getServiceName())==entry) try {
                    java.net.InetAddress address=result.getHost();
                    if(Build.VERSION.SDK_INT>=34)
                        for(java.net.InetAddress a:result.getHostAddresses()) if(a instanceof Inet4Address) {address=a;break;}
                    if(address instanceof Inet4Address) {
                        String url="http://"+address.getHostAddress()+":"+result.getPort();
                        JSONObject room=new JSONObject();
                        for(Map.Entry<String,byte[]> attr:result.getAttributes().entrySet())
                            room.put(attr.getKey(),new String(attr.getValue(),StandardCharsets.UTF_8));
                        if(room.optInt("players")>0 && room.optInt("players")<4 && room.has("name"))
                            rooms.put(entry.getServiceName(),room.put("url",url));
                    }
                } catch(Exception ignored) {}
                if(result==null && live.get(entry.getServiceName())==entry) retry.add(entry.getServiceName());
                resolving=false; next();
            }
        }
        public void onDiscoveryStarted(String type) {}
        public void onDiscoveryStopped(String type) {}
        public void onStartDiscoveryFailed(String type,int code) {
            synchronized(LobbyServices.this){if(browser==this) stop();}
        }
        public void onStopDiscoveryFailed(String type,int code) {}
    }
}
