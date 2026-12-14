// The network between the visitor and the servers.
//
// Shaping happens on the TCP byte stream, below TLS and HTTP/2, so everything that costs a round
// trip on a real connection costs one here: TCP connect, TLS 1.3, each request, and each time the
// congestion window has to grow before more bytes may be sent. CDP's throttling only adds a delay
// per request, which hides the cost of extra origins and of responses over ~14 kB.
import net from 'node:net';
import { INITIAL_CWND, MAX_CWND, MSS } from './config.mjs';

const now = () => performance.now();

/** The visitor's access link: one downstream pipe shared by all connections to all hosts. */
export class Link {
  downKbps = Infinity;
  freeAt = 0;
  waiting = []; // connections with something to send, round robin
  timer = null;
  bytesDown = 0;
  lastDelivery = 0; // when the latest byte reaches the visitor

  ready(connection) {
    if (!this.waiting.includes(connection)) this.waiting.push(connection);
    this.pump();
  }

  pump() {
    if (this.timer) return;
    for (;;) {
      const connection = this.waiting.shift();
      if (!connection) return;
      const t = now();
      if (this.freeAt > t + 1) {
        this.waiting.unshift(connection);
        this.timer = setTimeout(() => {
          this.timer = null;
          this.pump();
        }, this.freeAt - t);
        return;
      }
      const segment = connection.take();
      if (!segment) continue;
      const perByte = this.downKbps === Infinity ? 0 : 8 / this.downKbps; // ms
      this.freeAt = Math.max(this.freeAt, t - 1) + segment.length * perByte;
      this.bytesDown += segment.length;
      this.lastDelivery = this.freeAt + connection.rtt / 2;
      connection.deliver(segment, this.freeAt);
      if (connection.canSend()) this.waiting.push(connection);
    }
  }
}

/** Runs callbacks at given times, always in the order they were added (TCP never reorders). */
class DelayLine {
  items = [];
  timer = null;

  add(time, fn) {
    this.items.push({ time, fn });
    this.run();
  }

  run() {
    if (this.timer) return;
    while (this.items.length) {
      const wait = this.items[0].time - now();
      if (wait > 0.5) {
        this.timer = setTimeout(() => {
          this.timer = null;
          this.run();
        }, wait);
        return;
      }
      this.items.shift().fn();
    }
  }
}

class Connection {
  up = new DelayLine();
  down = new DelayLine();
  acks = new DelayLine();

  constructor(client, upstreamPort, link, rtt) {
    this.client = client;
    this.link = link;
    this.rtt = rtt;
    this.opened = now();
    this.queue = []; // server -> client bytes not yet on the wire
    this.queued = 0;
    this.inFlight = 0;
    this.cwnd = rtt > 0 ? INITIAL_CWND : Infinity;
    this.ended = false;
    this.server = net.connect({ port: upstreamPort, host: '127.0.0.1', noDelay: true });
    client.setNoDelay(true);

    client.on('data', (data) => {
      // connect() takes a round trip before the first byte may leave, then half a trip to arrive
      const sentAt = Math.max(now(), this.opened + this.rtt);
      this.up.add(sentAt + this.rtt / 2, () => this.server.writable && this.server.write(data));
    });
    this.server.on('data', (data) => {
      this.queue.push(data);
      this.queued += data.length;
      if (this.queued > 64 * 1024) this.server.pause(); // a server's send buffer, not infinite
      this.link.ready(this);
    });
    this.server.on('end', () => {
      this.ended = true;
      this.maybeEnd();
    });
    client.on('end', () => this.server.end());
    client.on('error', () => this.destroy());
    this.server.on('error', () => this.destroy());
    client.on('close', () => this.server.destroy());
  }

  canSend() {
    return this.queued > 0 && this.inFlight < this.cwnd;
  }

  take() {
    if (!this.canSend()) return null;
    // whole reads when unthrottled, TCP segments otherwise
    const size = this.rtt === 0 && this.link.downKbps === Infinity ? 65536 : MSS;
    const head = this.queue[0];
    const segment = head.subarray(0, size);
    if (segment.length === head.length) this.queue.shift();
    else this.queue[0] = head.subarray(segment.length);
    this.queued -= segment.length;
    this.inFlight += segment.length;
    if (this.queued < 32 * 1024 && this.server.isPaused()) this.server.resume();
    return segment;
  }

  deliver(segment, leavesAt) {
    this.down.add(leavesAt + this.rtt / 2, () => {
      if (this.client.writable) this.client.write(segment);
      this.acks.add(now() + this.rtt / 2, () => {
        // acknowledged: slow start, no loss
        this.inFlight -= segment.length;
        this.cwnd = Math.min(MAX_CWND, this.cwnd + segment.length);
        if (this.canSend()) this.link.ready(this);
        this.maybeEnd();
      });
    });
  }

  maybeEnd() {
    if (this.ended && this.queued === 0 && this.inFlight === 0) this.client.end();
  }

  destroy() {
    this.client.destroy();
    this.server.destroy();
  }
}

/** A public port that reaches `upstreamPort` through the simulated network. */
export async function shapedPort(upstreamPort, link, getRtt) {
  const connections = new Set();
  const server = net.createServer((client) => {
    const connection = new Connection(client, upstreamPort, link, getRtt());
    connections.add(connection);
    client.on('close', () => connections.delete(connection));
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  return {
    port: server.address().port,
    closeConnections() {
      for (const c of connections) c.destroy();
    }
  };
}
