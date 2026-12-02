package senqx.blastirmish;

import android.content.Context;
import android.net.nsd.NsdManager;
import android.net.nsd.NsdServiceInfo;
import android.net.Network;
import android.net.LinkAddress;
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
    private final android.os.Handler handler = new android.os.Handler(android.os.Looper.getMainLooper());
    private NsdManager.RegistrationListener registration;
    private NsdServiceInfo desired, active;
    private String published;
    private boolean registered, withdrawing;
    private int retryMs = 500;
    private final Runnable retry = this::reconcile;
    LobbyServices(Context context) { nsd = (NsdManager)context.getSystemService(Context.NSD_SERVICE); }

    // Registration and withdrawal are asynchronous. In particular, stopping a
    // registration before onServiceRegistered is unreliable on older devices.
    synchronized void publish(JSONObject room, Network network) {
        String next = room == null ? null : room.toString();
        if (java.util.Objects.equals(next, published)) return;
        published = next;
        desired = null;
        if (room != null) {
            NsdServiceInfo info = new NsdServiceInfo();
            info.setServiceType(TYPE);
            info.setServiceName("Blastirmish-" + room.optString("id"));
            info.setPort(room.optInt("port"));
            if (Build.VERSION.SDK_INT >= 33) info.setNetwork(network);
            for (String key : new String[]{"name","mode","version","players","ipv4"})
                info.setAttribute(key,room.optString(key));
            desired = info;
        }
        handler.removeCallbacks(retry);
        retryMs = 500;
        reconcile();
    }

    private void later() {
        handler.removeCallbacks(retry);
        handler.postDelayed(retry, retryMs);
        retryMs = Math.min(8000, retryMs * 2);
    }

    private synchronized void reconcile() {
        if (registration != null) {
            if (registered && !withdrawing && desired != active) {
                withdrawing = true;
                try { nsd.unregisterService(registration); }
                catch (IllegalArgumentException alreadyGone) { clearRegistration(); reconcile(); }
                catch (RuntimeException e) { withdrawing = false; later(); }
            }
            return;
        }
        if (desired == null) return;
        active = desired;
        registration = new NsdManager.RegistrationListener() {
            public void onRegistrationFailed(NsdServiceInfo s,int code) {
                synchronized (LobbyServices.this) {
                    if (registration != this) return;
                    clearRegistration();
                    if (desired != null) later();
                }
            }
            public void onServiceRegistered(NsdServiceInfo s) {
                synchronized (LobbyServices.this) {
                    if (registration != this) return;
                    registered = true;
                    reconcile();
                }
            }
            public void onServiceUnregistered(NsdServiceInfo s) {
                synchronized (LobbyServices.this) {
                    if (registration != this) return;
                    clearRegistration();
                    reconcile();
                }
            }
            public void onUnregistrationFailed(NsdServiceInfo s,int code) {
                synchronized (LobbyServices.this) {
                    if (registration != this) return;
                    withdrawing = false;
                    later();
                }
            }
        };
        try { nsd.registerService(active,NsdManager.PROTOCOL_DNS_SD,registration); }
        catch (RuntimeException e) { clearRegistration(); later(); }
    }

    private void clearRegistration() {
        registration = null;
        active = null;
        registered = withdrawing = false;
    }

    // Keep one browse operation alive while Connect is open. Stop/start polling
    // can repeatedly cancel the very first mDNS reply on a power-saving phone.
    private Browser browser;
    synchronized void watch(Network network, LinkAddress link) {
        if (browser != null && browser.network.equals(network) && browser.link.equals(link)) return;
        stop();
        Browser b = new Browser(network,link);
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
        final LinkAddress link;
        final Map<String,JSONObject> rooms=new java.util.LinkedHashMap<>();
        final Map<String,NsdServiceInfo> live=new java.util.HashMap<>();
        final java.util.ArrayDeque<NsdServiceInfo> queue=new java.util.ArrayDeque<>();
        final Set<String> retry = new HashSet<>();
        boolean resolving;
        Browser(Network network, LinkAddress link) { this.network=network; this.link=link; }
        public void onServiceFound(NsdServiceInfo info) {
            synchronized(LobbyServices.this) {
                String type = info.getServiceType();
                if(type != null && type.startsWith(".")) type = type.substring(1);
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
                if(live.get(entry.getServiceName())==entry) {
                    JSONObject room = result == null ? null : resolvedRoom(result);
                    if(room == null) retry.add(entry.getServiceName());
                    else rooms.put(entry.getServiceName(),room);
                }
                resolving=false; next();
            }
        }
        private JSONObject resolvedRoom(NsdServiceInfo result) {
            try {
                JSONObject room=new JSONObject();
                for(Map.Entry<String,byte[]> attr:result.getAttributes().entrySet())
                    room.put(attr.getKey(),new String(attr.getValue(),StandardCharsets.UTF_8));
                java.net.InetAddress address=result.getHost();
                if(Build.VERSION.SDK_INT>=34)
                    for(java.net.InetAddress a:result.getHostAddresses()) if(a instanceof Inet4Address) {address=a;break;}
                // Some resolvers only return AAAA on dual-stack Wi-Fi. The
                // phone HTTP listener binds IPv4; it publishes that address in TXT.
                if(!(address instanceof Inet4Address)) {
                    String ipv4=room.optString("ipv4");
                    if(!android.util.Patterns.IP_ADDRESS.matcher(ipv4).matches() || ipv4.contains(":")) return null;
                    address=java.net.InetAddress.getByName(ipv4);
                    byte[] peer=address.getAddress(), local=link.getAddress().getAddress();
                    int prefix=link.getPrefixLength();
                    if(prefix==0 || peer.length!=4) return null;
                    for(int bit=0;bit<prefix;bit++)
                        if(((peer[bit/8]^local[bit/8]) & (128 >> (bit%8)))!=0) return null;
                }
                if(address.isLoopbackAddress() || address.isAnyLocalAddress() || address.isMulticastAddress()
                    || result.getPort()<1 || result.getPort()>65535 || room.optInt("players")<1
                    || room.optInt("players")>=4 || !room.has("name")) return null;
                return room.put("url","http://"+address.getHostAddress()+":"+result.getPort());
            } catch(Exception ignored) { return null; }
        }
        public void onDiscoveryStarted(String type) {}
        public void onDiscoveryStopped(String type) {}
        public void onStartDiscoveryFailed(String type,int code) {
            synchronized(LobbyServices.this){if(browser==this) stop();}
        }
        public void onStopDiscoveryFailed(String type,int code) {}
    }
}
