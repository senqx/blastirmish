package senqx.blastirmish;

import java.io.IOException;
import java.net.*;
import java.nio.charset.StandardCharsets;
import java.util.LinkedHashSet;
import java.util.UUID;
import java.util.concurrent.TimeUnit;
import java.util.function.BooleanSupplier;
import java.util.function.Function;

/** IPv4 discovery on an already selected Wi-Fi network. No DNS or subnet scanning. */
final class LobbyBroadcast {
    static final int PORT = 37088;
    private static final String QUERY = "BLASTIRMISH_DISCOVERY_V1 ";

    static void answer(DatagramSocket socket, Function<String, byte[]> announcement) {
        byte[] buf = new byte[128];
        while (!socket.isClosed()) {
            DatagramPacket packet = new DatagramPacket(buf, buf.length);
            try {
                socket.receive(packet);
                String query = new String(buf, 0, packet.getLength(), StandardCharsets.US_ASCII);
                if (!query.startsWith(QUERY)) continue;
                String nonce = query.substring(QUERY.length());
                if (!nonce.matches("[0-9a-f]{16}")) continue;
                byte[] reply = announcement.apply(nonce);
                if (reply != null) socket.send(new DatagramPacket(reply, reply.length, packet.getSocketAddress()));
            } catch (IOException e) { if (socket.isClosed()) return; }
        }
    }

    interface Receiver { void accept(String nonce, DatagramPacket packet); }

    static InetAddress directed(Inet4Address local, int prefix) throws IOException {
        byte[] bytes = local.getAddress();
        for (int bit = prefix; bit < 32; bit++) bytes[bit/8] |= (byte)(128 >> (bit%8));
        return InetAddress.getByAddress(bytes);
    }

    static void search(DatagramSocket socket, Inet4Address local, int prefix, int port,
                       BooleanSupplier scanning, Receiver receive) throws IOException {
        LinkedHashSet<InetAddress> targets = new LinkedHashSet<>();
        if (prefix > 0 && prefix <= 30) targets.add(directed(local, prefix));
        targets.add(InetAddress.getByAddress(new byte[]{-1,-1,-1,-1}));
        String nonce = UUID.randomUUID().toString().replace("-","").substring(0,16);
        byte[] query = (QUERY + nonce).getBytes(StandardCharsets.US_ASCII);
        socket.setBroadcast(true);
        socket.setSoTimeout(200);
        long start = System.nanoTime(), nextSend = 0;
        byte[] buf = new byte[2048];
        while (scanning.getAsBoolean()) {
            long elapsed = TimeUnit.NANOSECONDS.toMillis(System.nanoTime() - start);
            if (elapsed >= 2200) break;
            if (elapsed >= nextSend) {
                nextSend = elapsed + 600;
                for (InetAddress target : targets) {
                    try { socket.send(new DatagramPacket(query, query.length, target, port)); }
                    catch (IOException ignored) { /* Another route or DNS-SD may still work. */ }
                }
            }
            DatagramPacket packet = new DatagramPacket(buf, buf.length);
            try { socket.receive(packet); receive.accept(nonce,packet); }
            catch (SocketTimeoutException ignored) { /* Check deadline and host changes. */ }
        }
    }
    private LobbyBroadcast() {}
}
