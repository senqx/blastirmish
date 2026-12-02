package senqx.blastirmish;

import android.content.Context;
import android.net.ConnectivityManager;
import android.net.LinkAddress;
import android.net.LinkProperties;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.net.wifi.WifiManager;
import com.getcapacitor.*;
import com.getcapacitor.annotation.CapacitorPlugin;
import fi.iki.elonen.NanoHTTPD;
import org.json.JSONObject;
import java.io.*;
import java.net.*;
import java.nio.charset.StandardCharsets;
import java.util.*;
import java.util.concurrent.*;
import java.util.concurrent.atomic.AtomicInteger;

@CapacitorPlugin(name = "NearbyLobby")
public class NearbyLobby extends Plugin {
    private final AtomicInteger serial = new AtomicInteger();
    private final Map<Integer, CompletableFuture<NanoHTTPD.Response>> replies = new ConcurrentHashMap<>();
    private final ExecutorService discovery = Executors.newSingleThreadExecutor();
    private final AtomicInteger browseEpoch = new AtomicInteger();
    private WifiManager.MulticastLock browseLock;
    private final ExecutorService transport = Executors.newFixedThreadPool(3);
    private volatile Map<String,Network> peers = Collections.emptyMap();
    private final Map<String,Network> selected = new ConcurrentHashMap<>();
    private final Map<String,String> roomIds = new ConcurrentHashMap<>();
    private LobbyServices services;
    @Override public void load() { services = new LobbyServices(getContext()); }
    private volatile NanoHTTPD server;
    private final android.os.Handler main = new android.os.Handler(android.os.Looper.getMainLooper());
    private boolean background;
    // Hidden WebViews throttle JS intervals. Drive the same authoritative engine
    // from Android's clock; keep at most one evaluation outstanding.
    private final Runnable pulse = new Runnable() {
        public void run() {
            if (!background || server == null) return;
            getBridge().getWebView().evaluateJavascript("window.dispatchEvent(new Event('lan-host-clock'))", value -> {
                main.removeCallbacks(this);
                if (background && server != null) main.postDelayed(this, 32);
            });
        }
    };
    private android.content.Intent serviceIntent() {
        return new android.content.Intent(getContext(),LanHostService.class);
    }
    private DatagramSocket listener;
    private WifiManager.MulticastLock receiveLock;
    private volatile JSONObject advert;
    private String roomId;
    private String version;
    private int port;
    private InetAddress address;
    private Network hostNetwork;

    private Network lan() throws IOException {
        ConnectivityManager manager = (ConnectivityManager)getContext().getSystemService(Context.CONNECTIVITY_SERVICE);
        List<Network> networks = new ArrayList<>(Arrays.asList(manager.getAllNetworks()));
        Network active = manager.getActiveNetwork();
        if (active != null) { networks.remove(active); networks.add(0,active); }
        for (Network n : networks) {
            NetworkCapabilities caps = manager.getNetworkCapabilities(n);
            LinkProperties link = manager.getLinkProperties(n);
            if (caps == null || link == null || caps.hasTransport(NetworkCapabilities.TRANSPORT_VPN) || !(caps.hasTransport(NetworkCapabilities.TRANSPORT_WIFI)
                    || caps.hasTransport(NetworkCapabilities.TRANSPORT_ETHERNET))) continue;
            for (LinkAddress ip : link.getLinkAddresses())
                if (ip.getAddress() instanceof Inet4Address) return n;
        }
        throw new IOException("Connect to Wi-Fi to open a LAN lobby.");
    }

    private LinkAddress ipv4(Network net) throws IOException {
        ConnectivityManager manager = (ConnectivityManager)getContext().getSystemService(Context.CONNECTIVITY_SERVICE);
        LinkProperties link = manager.getLinkProperties(net);
        if (link != null) for (LinkAddress ip : link.getLinkAddresses()) if (ip.getAddress() instanceof Inet4Address) return ip;
        throw new IOException("Wi-Fi disconnected.");
    }
    @PluginMethod public void start(PluginCall call) {
        try {
            shutdown();
            version=getContext().getPackageManager().getPackageInfo(getContext().getPackageName(),0).versionName;
            Network network = lan();
            hostNetwork = network;
            address = ipv4(network).getAddress();
            server = new NanoHTTPD(address.getHostAddress(), 0) {
                @Override protected ClientHandler createClientHandler(Socket socket, InputStream stream) {
                    // Small RPC replies should not wait for the previous segment's ACK.
                    try { socket.setTcpNoDelay(true); } catch (SocketException ignored) {}
                    return super.createClientHandler(socket, stream);
                }
                @Override public Response serve(IHTTPSession s) { return handle(s); }
            };
            server.start(4000, true);
            port = server.getListeningPort();
            roomId = UUID.randomUUID().toString();
            advert = announcement(call.getString("name","Player"), 1, "ffa");
            receiveLock = multicast("Blastirmish host");
            try {
                listener = new DatagramSocket(null);
                listener.setReuseAddress(true);
                listener.bind(new InetSocketAddress(LobbyBroadcast.PORT));
                network.bindSocket(listener);
                final DatagramSocket socket = listener;
                Thread answering = new Thread(() -> LobbyBroadcast.answer(socket,this::udpAnnouncement), "Blastirmish discovery");
                answering.setDaemon(true);
                answering.start();
            } catch (IOException udpUnavailable) {
                if (listener != null) listener.close();
                listener=null; // DNS-SD and direct joining still work.
            }
            androidx.core.content.ContextCompat.startForegroundService(getContext(),serviceIntent());
            services.publish(advert,hostNetwork);
            call.resolve(new JSObject().put("url", "http://" + address.getHostAddress() + ":" + port));
        } catch (Exception e) { shutdown(); call.reject("LAN unavailable: " + e.getMessage()); }
    }
    private WifiManager.WifiLock matchLock;
    private synchronized void setMatchRadio(boolean active) {
        if (!active) {
            if (matchLock != null && matchLock.isHeld()) matchLock.release();
            matchLock=null;
            return;
        }
        if (matchLock!=null || android.os.Build.VERSION.SDK_INT<29) return;
        WifiManager wifi=(WifiManager)getContext().getApplicationContext().getSystemService(Context.WIFI_SERVICE);
        if (wifi==null) return;
        try {
            matchLock=wifi.createWifiLock(WifiManager.WIFI_MODE_FULL_LOW_LATENCY,"Blastirmish match");
            matchLock.acquire();
        } catch (RuntimeException unsupported) { matchLock=null; }
    }
    @PluginMethod public void matchRadio(PluginCall call) {
        setMatchRadio(call.getBoolean("active", false));
        call.resolve();
    }
    private WifiManager.MulticastLock multicast(String tag) {
        WifiManager wifi=(WifiManager)getContext().getApplicationContext().getSystemService(Context.WIFI_SERVICE);
        if(wifi==null) return null;
        try {
            WifiManager.MulticastLock lock=wifi.createMulticastLock(tag);
            lock.acquire(); return lock;
        } catch(RuntimeException unavailable){return null;}
    }
    private synchronized void endBrowse() {
        browseEpoch.incrementAndGet();
        services.stop();
        if(browseLock!=null && browseLock.isHeld()) browseLock.release();
        browseLock=null;
    }
    @PluginMethod public void stopDiscovery(PluginCall call) { endBrowse(); call.resolve(); }
    private JSONObject announcement(String name, int players, String mode) {
        return new JSObject().put("id", roomId).put("version",version).put("name", name + "'s lobby").put("port", port)
                .put("players", players).put("mode", mode).put("ipv4",address.getHostAddress());
    }
    @PluginMethod public void advertise(PluginCall call) {
        advert = call.getBoolean("open",false) && server != null
                ? announcement(call.getString("name","Player"),call.getInt("players",1),call.getString("mode","ffa")) : null;
        services.publish(advert,hostNetwork);
        call.resolve();
    }
    private byte[] udpAnnouncement(String nonce) {
        JSONObject current = advert;
        if (current == null) return null;
        try {
            return new JSONObject(current.toString()).put("nonce",nonce).toString().getBytes(StandardCharsets.UTF_8);
        } catch(org.json.JSONException ignored) { return null; }
    }
    @PluginMethod public void discover(PluginCall call) {
        int epoch=browseEpoch.get();
        discovery.execute(() -> {
            Map<String, JSONObject> found = new ConcurrentHashMap<>();
            try {
                Network network = lan();
                LinkAddress link = ipv4(network);
                synchronized(this) {
                    if(epoch!=browseEpoch.get()) {call.resolve(new JSObject().put("servers",new org.json.JSONArray()));return;}
                    if(browseLock==null) browseLock=multicast("Blastirmish browse");
                    services.watch(network,link);
                }
                try (DatagramSocket sock = new DatagramSocket()) {
                    network.bindSocket(sock);
                    LobbyBroadcast.search(sock,(Inet4Address)link.getAddress(),link.getPrefixLength(),LobbyBroadcast.PORT,
                        () -> epoch==browseEpoch.get() && found.size()<64, (nonce,packet) -> {
                            try {
                                JSONObject r = new JSONObject(new String(packet.getData(),0,packet.getLength(),StandardCharsets.UTF_8));
                                int port=r.optInt("port"), count=r.optInt("players");
                                if(!nonce.equals(r.optString("nonce")) || port<1 || port>65535 || count<1 || count>=4) return;
                                String url="http://"+packet.getAddress().getHostAddress()+":"+port;
                                found.put(url,r.put("url",url));
                            } catch(org.json.JSONException ignored) {}
                        });
                } catch (IOException ignored) { /* Broadcast is optional. */ }
                synchronized(this) {
                    if(epoch==browseEpoch.get()) {
                        services.collect(found);
                        peers = peerSnapshot(found.keySet(),network);
                    } else found.clear();
                }
                call.resolve(new JSObject().put("servers",new org.json.JSONArray(found.values())));
            } catch(Exception e){call.reject(e.getMessage());}
        });
    }
    private static Map<String,Network> peerSnapshot(Set<String> urls,Network network) {
        Map<String,Network> snapshot = new HashMap<>();
        for(String url : urls) snapshot.put(url,network);
        return snapshot;
    }
    // Keep the installed UI and send only room commands over the discovered Wi-Fi network.
    // A code identifies one IPv4 endpoint, not an arbitrary URL. Only accept
    // unicast peers on the selected local link; never follow redirects or use DNS.
    @PluginMethod public void selectCode(PluginCall call) {
        try {
            Network net=lan(); LinkAddress local=ipv4(net);
            long ip=call.getData().optLong("ip",-1L);
            int port=call.getInt("port",0);
            if(ip<0 || ip>0xffffffffL || port<1 || port>65535) throw new IOException("Invalid room code.");
            byte[] bytes={(byte)(ip>>>24),(byte)(ip>>>16),(byte)(ip>>>8),(byte)ip};
            InetAddress peer=InetAddress.getByAddress(bytes);
            long self=0; for(byte b:local.getAddress().getAddress()) self=(self<<8)|(b&255);
            int prefix=local.getPrefixLength(); long mask=0xffffffffL << (32-prefix) & 0xffffffffL;
            if(prefix==0 || ((self^ip)&mask)!=0 || ip==self || (ip>>>24)==0 || peer.isLoopbackAddress() || peer.isMulticastAddress()
                || (prefix<=30 && (ip==(self&mask) || ip==((self&mask)|(~mask&0xffffffffL)))))
                throw new IOException("This code is not on your Wi-Fi subnet. Check the code and the network.");
            String endpoint="http://"+peer.getHostAddress()+":"+port;
            roomIds.clear(); selected.clear(); selected.put(endpoint,net);
            call.resolve(new JSObject().put("url",endpoint));
        } catch(Exception e){ call.reject(e.getMessage()); }
    }
    @PluginMethod public void roomRequest(PluginCall call) {
        String endpoint = call.getString("endpoint",""), path = call.getString("path","");
        if ("version".equals(path)) {
            Network peer = peers.get(endpoint);
            if (peer != null) { roomIds.clear(); selected.clear(); selected.put(endpoint,peer); }
        }
        Network network = selected.get(endpoint);
        if (network == null || !path.matches("version|join|peer|state|chairs|input|ping|configure|start|leave|pause|leader|rematch")) {
            call.reject("Find the lobby in Connect and try again."); return;
        }
        transport.execute(() -> {
            HttpURLConnection connection = null;
            try {
                connection = (HttpURLConnection)network.openConnection(new URL(endpoint+"/api/"+path), Proxy.NO_PROXY);
                connection.setInstanceFollowRedirects(false);
                connection.setUseCaches(false);
                connection.setConnectTimeout(3000);
                connection.setReadTimeout(4500);
                if (!path.equals("version")) {
                    connection.setRequestMethod("POST");
                    connection.setRequestProperty("Content-Type","application/json");
                    String token = call.getString("token","");
                    if (!token.isEmpty()) connection.setRequestProperty("Authorization","Bearer "+token);
                    byte[] data = call.getObject("data",new JSObject()).toString().getBytes(StandardCharsets.UTF_8);
                    connection.setDoOutput(true);
                    connection.setFixedLengthStreamingMode(data.length);
                    try (OutputStream out=connection.getOutputStream()) { out.write(data); }
                }
                int code=connection.getResponseCode();
                try (BufferedReader in = new BufferedReader(new InputStreamReader(code < 400 ? connection.getInputStream() : connection.getErrorStream(),StandardCharsets.UTF_8))) {
                    StringBuilder body=new StringBuilder();
                    char[] buf=new char[4096]; int count;
                    while ((count=in.read(buf))!=-1) {
                        body.append(buf,0,count);
                        if (body.length()>1048576) throw new IOException("Invalid room response.");
                    }
                    JSObject reply = new JSObject(body.toString());
                    if ("version".equals(path) && code==200 && selected.get(endpoint)==network) {
                        String id = reply.optString("id");
                        if (!id.isEmpty()) roomIds.put(endpoint,id);
                    }
                    call.resolve(reply);
                }
            } catch(Exception e) {
                if ("state".equals(path)) recoverRoute(endpoint,network);
                call.reject("Lost contact with the lobby. Check your Wi-Fi and try again."); }
            finally { if(connection!=null) connection.disconnect(); }
        });
    }
    // Android assigns a new Network object after Wi-Fi is disabled/re-enabled.
    // Probe only the already selected endpoint, without sending a seat token.
    private void recoverRoute(String endpoint, Network old) {
        String expected = roomIds.get(endpoint);
        if (expected == null) return;
        HttpURLConnection probe = null;
        try {
            Network next = lan();
            if (next.equals(old)) return;
            URL url = new URL(endpoint + "/api/version");
            LinkAddress local = ipv4(next);
            byte[] self = local.getAddress().getAddress(), target = InetAddress.getByName(url.getHost()).getAddress();
            if (target.length != 4 || local.getPrefixLength()==0) return;
            for(int bit=0;bit<local.getPrefixLength();bit++)
                if(((self[bit/8]^target[bit/8]) & (128 >> (bit%8)))!=0) return;
            probe = (HttpURLConnection)next.openConnection(url,Proxy.NO_PROXY);
            probe.setInstanceFollowRedirects(false);
            probe.setUseCaches(false);
            probe.setConnectTimeout(1000);
            probe.setReadTimeout(1000);
            if (probe.getResponseCode()!=200) return;
            try (InputStream in=probe.getInputStream()) {
                byte[] buf=new byte[512];
                int used=0, n;
                while(used<buf.length && (n=in.read(buf,used,buf.length-used))!=-1) used+=n;
                if(used<buf.length && expected.equals(new JSONObject(new String(buf,0,used,StandardCharsets.UTF_8)).optString("id")))
                    selected.replace(endpoint,old,next);
            }
        } catch(Exception unavailable) { /* Next poll retries while the session is live. */ }
        finally { if(probe!=null) probe.disconnect(); }
    }
    private static NanoHTTPD.Response json(NanoHTTPD.Response.Status status, JSONObject data) {
        NanoHTTPD.Response r = NanoHTTPD.newFixedLengthResponse(status,"application/json",data.toString());
        r.addHeader("Cache-Control","no-store");
        return r;
    }
    private static NanoHTTPD.Response error(NanoHTTPD.Response.Status status, String message){
        return json(status,new JSObject().put("error",message));
    }
    private NanoHTTPD.Response handle(NanoHTTPD.IHTTPSession s) {
        String path=s.getUri();
        try {
            String authority=address.getHostAddress()+":"+port;
            if (!authority.equals(s.getHeaders().get("host")))
                return error(NanoHTTPD.Response.Status.FORBIDDEN,"Use the lobby address.");
            if (s.getMethod()==NanoHTTPD.Method.GET) {
                if(path.equals("/api/version")){
                    NanoHTTPD.Response r=json(NanoHTTPD.Response.Status.OK,new JSObject().put("version",version).put("id",roomId));
                    r.addHeader("Access-Control-Allow-Origin","*");
                    return r;
                }
                if(path.equals("/build.json")) return json(NanoHTTPD.Response.Status.OK,new JSObject().put("version",version));
                if(path.equals("/api/info")) return json(NanoHTTPD.Response.Status.OK,new JSObject().put("lan",true));
                if(path.equals("/")) path="/index.html";
                if(!path.matches("/(?:engine/|icons/)?[a-zA-Z0-9_-]+\\.(?:html|mjs|wasm|css|svg|png|webmanifest)"))
                    return error(NanoHTTPD.Response.Status.NOT_FOUND,"Unknown resource.");
                String ext=path.substring(path.lastIndexOf('.')+1);
                String mime = switch(ext) {
                    case "html" -> "text/html"; case "mjs" -> "text/javascript"; case "wasm" -> "application/wasm";
                    case "css" -> "text/css"; case "svg" -> "image/svg+xml"; case "png" -> "image/png";
                    default -> "application/manifest+json";
                };
                return NanoHTTPD.newChunkedResponse(NanoHTTPD.Response.Status.OK,mime,getContext().getAssets().open("public"+path));
            }
            if (s.getMethod()!=NanoHTTPD.Method.POST || !path.matches("/api/(join|peer|state|chairs|input|ping|configure|start|leave|pause|leader|rematch)"))
                return error(NanoHTTPD.Response.Status.NOT_FOUND,"Unknown room command.");
            String origin=s.getHeaders().get("origin");
            if(origin!=null && !origin.equals("http://"+authority))
                return error(NanoHTTPD.Response.Status.FORBIDDEN,"Use the host's game page.");
            int length = Integer.parseInt(s.getHeaders().getOrDefault("content-length","0"));
            if(length<2 || length>8192 || replies.size()>=16)
                return error(NanoHTTPD.Response.Status.BAD_REQUEST,"Invalid or busy request.");
            byte[] body = new byte[length];
            new DataInputStream(s.getInputStream()).readFully(body);
            String auth=s.getHeaders().getOrDefault("authorization","");
            int id=serial.incrementAndGet();
            JSObject message=new JSObject().put("id",id).put("path",path.substring(5))
                    .put("token",auth.startsWith("Bearer ")?auth.substring(7):"")
                    .put("data",new JSONObject(new String(body, StandardCharsets.UTF_8)));
            CompletableFuture<NanoHTTPD.Response> future=new CompletableFuture<>();
            replies.put(id,future);
            try { getBridge().execute(() -> notifyListeners("request",message)); return future.get(3,TimeUnit.SECONDS); }
            finally { replies.remove(id); }
        } catch(FileNotFoundException e){return error(NanoHTTPD.Response.Status.NOT_FOUND,"Unknown resource.");}
        catch(Exception e){return error(NanoHTTPD.Response.Status.BAD_REQUEST,"The lobby is unavailable.");}
    }
    @PluginMethod public void reply(PluginCall call){
        CompletableFuture<NanoHTTPD.Response> f=replies.get(call.getInt("id",-1));
        if(f!=null) f.complete(json(call.getInt("status",400)==200?NanoHTTPD.Response.Status.OK:NanoHTTPD.Response.Status.BAD_REQUEST,call.getObject("body",new JSObject())));
        call.resolve();
    }
    private void shutdown(){
        setMatchRadio(false);
        advert=null;
        services.publish(null,null);
        hostNetwork=null;
        if(receiveLock!=null && receiveLock.isHeld()) receiveLock.release();
        receiveLock=null;
        if(listener!=null){listener.close();listener=null;}
        for(CompletableFuture<NanoHTTPD.Response> f: replies.values()) f.cancel(false);
        if(server!=null){server.stop();server=null;getContext().stopService(serviceIntent());}
        main.removeCallbacks(pulse);
    }
    @PluginMethod public void stop(PluginCall call){shutdown();call.resolve();}
    @Override protected void handleOnPause(){endBrowse();background=true;main.removeCallbacks(pulse);if(server!=null) main.post(pulse);}
    @Override protected void handleOnResume(){background=false;main.removeCallbacks(pulse);}
    @Override protected void handleOnDestroy(){endBrowse();shutdown();discovery.shutdownNow();transport.shutdownNow();}
}
