// The seat is authenticated by the existing room RPC before exchanging SDP.
// No signaling service, STUN or relay: only directly reachable candidates.
export class LanPeer {
  constructor(receive) {
    this.pc = new RTCPeerConnection({ iceServers: [] });
    this.channel = this.pc.createDataChannel('blastirmish', { negotiated: true, id: 0 });
    this.channel.onmessage = e => {
      try {
        receive(JSON.parse(e.data));
      } catch {
        this.close();
      }
    };
    this.channel.onclose = () => this.close();
  }
  async describe() {
    await this.pc.setLocalDescription();
    const pc = this.pc;
    if (pc.iceGatheringState !== 'complete') {
      await new Promise(resolve => {
        const done = () => {
          clearTimeout(timer);
          pc.removeEventListener('icegatheringstatechange', check);
          resolve();
        };
        const check = () => {
          if (pc.iceGatheringState === 'complete') done();
        };
        const timer = setTimeout(done, 900);
        pc.addEventListener('icegatheringstatechange', check);
        check();
      });
    }
    return pc.localDescription.sdp;
  }
  async accept(type, sdp) {
    if (typeof sdp !== 'string' || sdp.length > 7000) throw Error('Invalid LAN handshake.');
    await this.pc.setRemoteDescription({ type, sdp });
  }
  get writable() {
    return this.channel.readyState === 'open' && this.channel.bufferedAmount < 8192;
  }
  send(packet) {
    return this.sendText(JSON.stringify(packet));
  }
  sendText(wire) {
    if (!this.writable) return false;
    try {
      this.channel.send(wire);
      return true;
    } catch {
      this.close();
      return false;
    }
  }
  close() {
    if (this.pc.signalingState !== 'closed') this.pc.close();
  }
}
