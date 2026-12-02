package senqx.blastirmish;

import java.net.*;
import java.nio.charset.StandardCharsets;
import java.util.*;
import java.util.concurrent.atomic.AtomicReference;

/** Exercises the Android host and guest wire code with real broadcast packets, not a loopback query. */
public final class LobbyBroadcastTest {
    private static String search(InterfaceAddress link, int port) throws Exception {
        AtomicReference<String> seen = new AtomicReference<>();
        try (DatagramSocket guest = new DatagramSocket(new InetSocketAddress(link.getAddress(),0))) {
            LobbyBroadcast.search(guest,(Inet4Address)link.getAddress(),link.getNetworkPrefixLength(),port,
                () -> seen.get()==null, (nonce,packet) -> {
                    String msg=new String(packet.getData(),0,packet.getLength(),StandardCharsets.US_ASCII);
                    if (packet.getAddress().equals(link.getAddress()) && msg.startsWith(nonce+":"))
                        seen.set(msg.substring(nonce.length()+1));
                });
        }
        return seen.get();
    }
    private static Thread listen(DatagramSocket host, String name) {
        Thread thread = new Thread(() -> LobbyBroadcast.answer(host,
            nonce -> (nonce+":"+name).getBytes(StandardCharsets.US_ASCII)));
        thread.setDaemon(true);
        thread.start();
        return thread;
    }
    public static void main(String[] args) throws Exception {
        InterfaceAddress link = NetworkInterface.getByName(args[0]).getInterfaceAddresses().stream()
            .filter(a -> a.getBroadcast()!=null)
            .findFirst().orElseThrow(() -> new AssertionError("Test needs a broadcast-capable IPv4 interface"));
        if(!link.getBroadcast().equals(LobbyBroadcast.directed((Inet4Address)link.getAddress(),link.getNetworkPrefixLength())))
            throw new AssertionError("Directed broadcast does not match interface broadcast");
        int port;
        Thread old;
        try(DatagramSocket host=new DatagramSocket(0)) {
            port=host.getLocalPort();
            old=listen(host,"first");
            if(!"first".equals(search(link,port))) throw new AssertionError("Missing first lobby");
        }
        old.join(1000);
        if(old.isAlive() || search(link,port)!=null) throw new AssertionError("Offline room still advertised");
        try(DatagramSocket host=new DatagramSocket(port)) {
            listen(host,"reopened");
            if(!"reopened".equals(search(link,port))) throw new AssertionError("Missing reopened lobby");
        }
        System.out.println("PASS native UDP broadcast, offline withdrawal and rediscovery on the same port");
    }
}
