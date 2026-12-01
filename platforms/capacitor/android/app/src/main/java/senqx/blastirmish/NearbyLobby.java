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
    private static final int PORT = 37088;
    private static final String QUERY = "BLASTIRMISH_DISCOVERY_V1 ";
    private final AtomicInteger serial = new AtomicInteger();
    private final Map<Integer, CompletableFuture<NanoHTTPD.Response>> replies = new ConcurrentHashMap<>();
    private final ExecutorService discovery = Executors.newSingleThreadExecutor();
    private final AtomicInteger browseEpoch = new AtomicInteger();
    private WifiManager.MulticastLock browseLock;
    private final ExecutorService transport = Executors.newFixedThreadPool(3);
    private final Map<String,Network> peers = new ConcurrentHashMap<>();
    private final Map<String,Network> selected = new ConcurrentHashMap<>();
    private LobbyServices services;
    @Override public void load() { services = new LobbyServices(getContext()); }
    private NanoHTTPD server;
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
                listener.bind(new InetSocketAddress(PORT));
                network.bindSocket(listener);
                final DatagramSocket socket = listener;
                Thread answering = new Thread(() -> answerQueries(socket), "Blastirmish discovery");
                answering.setDaemon(true);
                answering.start();
            } catch (IOException udpUnavailable) {
                if (listener != null) listener.close();
                listener=null; // DNS-SD and direct joining still work.
            }
            services.publish(advert,hostNetwork);
            call.resolve(new JSObject().put("url", "http://" + address.getHostAddress() + ":" + port));
        } catch (Exception e) { shutdown(); call.reject("LAN unavailable: " + e.getMessage()); }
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
                .put("players", players).put("mode", mode);
    }
    @PluginMethod public void advertise(PluginCall call) {
        advert = call.getBoolean("open",false) && server != null
                ? announcement(call.getString("name","Player"),call.getInt("players",1),call.getString("mode","ffa")) : null;
        services.publish(advert,hostNetwork);
        call.resolve();
    }
    private void answerQueries(DatagramSocket socket) {
        byte[] buf = new byte[128];
        while (!socket.isClosed()) {
            DatagramPacket p = new DatagramPacket(buf, buf.length);
            try {
                socket.receive(p);
                String q = new String(buf,0,p.getLength(),StandardCharsets.US_ASCII);
                JSONObject current = advert;
                if (current == null || !q.startsWith(QUERY) || !q.substring(QUERY.length()).matches("[0-9a-f]{16}")) continue;
                byte[] out = new JSONObject(current.toString()).put("nonce",q.substring(QUERY.length()))
                        .toString().getBytes(StandardCharsets.UTF_8);
                socket.send(new DatagramPacket(out,out.length,p.getSocketAddress()));
            } catch (Exception ignored) { if (socket.isClosed()) return; }
        }
    }
    @PluginMethod public void discover(PluginCall call) {
        int epoch=browseEpoch.get();
        discovery.execute(() -> {
            Map<String, JSONObject> found = new ConcurrentHashMap<>();
            try {
                Network network = lan();
                synchronized(this) {
                    if(epoch!=browseEpoch.get()) {call.resolve(new JSObject().put("servers",new org.json.JSONArray()));return;}
                    if(browseLock==null) browseLock=multicast("Blastirmish browse");
                    services.watch(network);
                }
                try (DatagramSocket sock = new DatagramSocket()) {
                network.bindSocket(sock);
                LinkAddress link = ipv4(network);
                long until = android.os.SystemClock.elapsedRealtime()+2200;

                byte[] broadcast = link.getAddress().getAddress();
                for (int bit=link.getPrefixLength();bit<32;bit++) broadcast[bit/8] |= (byte)(128 >> (bit%8));
                String nonce = UUID.randomUUID().toString().replace("-","").substring(0,16);
                byte[] query = (QUERY+nonce).getBytes(StandardCharsets.US_ASCII);
                sock.setBroadcast(true);
                sock.setSoTimeout(200);
                long retry = 0;
                byte[] raw = new byte[2048];
                while (android.os.SystemClock.elapsedRealtime()<until && epoch==browseEpoch.get() && found.size()<64) {
                    if (android.os.SystemClock.elapsedRealtime() >= retry) {
                        retry = android.os.SystemClock.elapsedRealtime()+600;
                        for (InetAddress target : new InetAddress[]{InetAddress.getByAddress(broadcast),InetAddress.getByName("255.255.255.255")}) {
                            try { sock.send(new DatagramPacket(query,query.length,target,PORT)); } catch (IOException ignored) {}
                        }
                    }
                    DatagramPacket packet=new DatagramPacket(raw,raw.length);
                    try {
                        sock.receive(packet);
                        JSONObject r = new JSONObject(new String(raw,0,packet.getLength(),StandardCharsets.UTF_8));
                        int peerPort=r.optInt("port"), count=r.optInt("players");
                        if(!nonce.equals(r.optString("nonce")) || peerPort<1 || peerPort>65535 || count<1 || count>4) continue;
                        String url="http://"+packet.getAddress().getHostAddress()+":"+peerPort;
                        found.put(url,r.put("url",url));
                    } catch(SocketTimeoutException | org.json.JSONException ignored) {}
                }
                } catch (IOException ignored) { /* Broadcast is optional. */ }
                services.collect(found);
                peers.clear();
                found.keySet().forEach(url -> peers.put(url,network));
                call.resolve(new JSObject().put("servers",new org.json.JSONArray(found.values())));
            } catch(Exception e){call.reject(e.getMessage());}
        });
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
            selected.clear(); selected.put(endpoint,net);
            call.resolve(new JSObject().put("url",endpoint));
        } catch(Exception e){ call.reject(e.getMessage()); }
    }
    @PluginMethod public void roomRequest(PluginCall call) {
        String endpoint = call.getString("endpoint",""), path = call.getString("path","");
        if ("version".equals(path) && peers.containsKey(endpoint)) {
            selected.clear();
            Network peer = peers.get(endpoint);
            if (peer != null) selected.put(endpoint,peer);
        }
        Network network = selected.get(endpoint);
        if (network == null || !path.matches("version|join|state|chairs|input|ping|configure|start|leave|pause|leader|lobby")) {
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
                    call.resolve(new JSObject(body.toString()));
                }
            } catch(Exception e) { call.reject("Lost contact with the lobby. Check your Wi-Fi and try again."); }
            finally { if(connection!=null) connection.disconnect(); }
        });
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
                    NanoHTTPD.Response r=json(NanoHTTPD.Response.Status.OK,new JSObject().put("version",version));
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
            if (s.getMethod()!=NanoHTTPD.Method.POST || !path.matches("/api/(join|state|chairs|input|ping|configure|start|leave|pause|leader|lobby)"))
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
            try { notifyListeners("request",message); return future.get(3,TimeUnit.SECONDS); }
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
        advert=null;
        services.publish(null,null);
        hostNetwork=null;
        if(receiveLock!=null && receiveLock.isHeld()) receiveLock.release();
        receiveLock=null;
        if(listener!=null){listener.close();listener=null;}
        for(CompletableFuture<NanoHTTPD.Response> f: replies.values()) f.cancel(false);
        if(server!=null){server.stop();server=null;}
    }
    @PluginMethod public void stop(PluginCall call){shutdown();call.resolve();}
    @Override protected void handleOnPause(){endBrowse();}
    @Override protected void handleOnDestroy(){endBrowse();shutdown();discovery.shutdownNow();transport.shutdownNow();}
}
