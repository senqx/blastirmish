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
    private NanoHTTPD server;
    private DatagramSocket listener;
    private WifiManager.MulticastLock receiveLock;
    private volatile JSONObject advert;
    private String roomId;
    private String version;
    private int port;
    private InetAddress address;

    private LinkAddress lan() throws IOException {
        ConnectivityManager manager = (ConnectivityManager)getContext().getSystemService(Context.CONNECTIVITY_SERVICE);
        for (Network n : manager.getAllNetworks()) {
            NetworkCapabilities caps = manager.getNetworkCapabilities(n);
            LinkProperties link = manager.getLinkProperties(n);
            if (caps == null || link == null || !(caps.hasTransport(NetworkCapabilities.TRANSPORT_WIFI)
                    || caps.hasTransport(NetworkCapabilities.TRANSPORT_ETHERNET))) continue;
            for (LinkAddress ip : link.getLinkAddresses())
                if (ip.getAddress() instanceof Inet4Address) return ip;
        }
        throw new IOException("Connect to Wi-Fi to open a LAN lobby.");
    }

    @PluginMethod public void start(PluginCall call) {
        try {
            shutdown();
            version=getContext().getPackageManager().getPackageInfo(getContext().getPackageName(),0).versionName;
            address = lan().getAddress();
            server = new NanoHTTPD(address.getHostAddress(), 0) {
                @Override public Response serve(IHTTPSession s) { return handle(s); }
            };
            server.start(4000, true);
            port = server.getListeningPort();
            roomId = UUID.randomUUID().toString();
            advert = announcement(call.getString("name","Player"), 1, "ffa");
            WifiManager wifi = (WifiManager)getContext().getApplicationContext().getSystemService(Context.WIFI_SERVICE);
            if (wifi != null) {
                receiveLock = wifi.createMulticastLock("Blastirmish lobby discovery");
                receiveLock.acquire();
            }
            listener = new DatagramSocket(null);
            listener.setReuseAddress(true);
            listener.bind(new InetSocketAddress(PORT));
            final DatagramSocket socket = listener;
            Thread answering = new Thread(() -> answerQueries(socket), "Blastirmish discovery");
            answering.setDaemon(true);
            answering.start();
            call.resolve(new JSObject().put("url", "http://" + address.getHostAddress() + ":" + port));
        } catch (Exception e) { shutdown(); call.reject("LAN unavailable: " + e.getMessage()); }
    }
    private JSONObject announcement(String name, int players, String mode) {
        return new JSObject().put("id", roomId).put("version",version).put("name", name + "'s lobby").put("port", port)
                .put("players", players).put("mode", mode);
    }
    @PluginMethod public void advertise(PluginCall call) {
        advert = call.getBoolean("open",false) && server != null
                ? announcement(call.getString("name","Player"),call.getInt("players",1),call.getString("mode","ffa")) : null;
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
        discovery.execute(() -> {
            Map<String, JSONObject> found = new LinkedHashMap<>();
            try (DatagramSocket sock = new DatagramSocket()) {
                LinkAddress link = lan();
                byte[] broadcast = link.getAddress().getAddress();
                for (int bit=link.getPrefixLength();bit<32;bit++) broadcast[bit/8] |= (byte)(128 >> (bit%8));
                String nonce = UUID.randomUUID().toString().replace("-","").substring(0,16);
                byte[] query = (QUERY+nonce).getBytes(StandardCharsets.US_ASCII);
                sock.setBroadcast(true);
                sock.setSoTimeout(200);
                sock.send(new DatagramPacket(query,query.length,InetAddress.getByAddress(broadcast),PORT));
                long until = android.os.SystemClock.elapsedRealtime()+1200;
                byte[] raw = new byte[2048];
                while (android.os.SystemClock.elapsedRealtime()<until && found.size()<64) {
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
                call.resolve(new JSObject().put("servers",new org.json.JSONArray(found.values())));
            } catch(Exception e){call.reject(e.getMessage());}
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
            if (s.getMethod()!=NanoHTTPD.Method.POST || !path.matches("/api/(join|state|input|ping|configure|start|leave|pause|leader|lobby)"))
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
        if(receiveLock!=null && receiveLock.isHeld()) receiveLock.release();
        receiveLock=null;
        if(listener!=null){listener.close();listener=null;}
        for(CompletableFuture<NanoHTTPD.Response> f: replies.values()) f.cancel(false);
        if(server!=null){server.stop();server=null;}
    }
    @PluginMethod public void stop(PluginCall call){shutdown();call.resolve();}
    @Override protected void handleOnDestroy(){shutdown();discovery.shutdownNow();}
}
