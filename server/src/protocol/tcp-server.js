const net = require('net');
const { MessageHandler } = require('./message-handler');

const MAX_PACKET = 1024 * 1024;
const HEARTBEAT_MS = 10000;

class TcpGameServer {
  constructor(port, host, db) {
    this.port = port;
    this.host = host;
    this.db = db;
    this.clients = new Map();
    this.nextClientId = 1;
    this.handler = new MessageHandler(db);
  }

  start(callback) {
    this.server = net.createServer((socket) => this.onConnection(socket));
    this.server.on('error', (err) => console.error('[TCP] Server error:', err.message));
    this.server.listen(this.port, this.host, callback);
  }

  onConnection(socket) {
    const clientId = this.nextClientId++;
    const client = {
      id: clientId,
      socket,
      accountId: null,
      roleId: null,
      serverId: null,
      buffer: Buffer.alloc(0)
    };
    this.clients.set(clientId, client);
    console.log(`[TCP] Client ${clientId} connected from ${socket.remoteAddress}`);

    socket.on('data', (data) => this.onData(client, data));
    socket.on('close', () => this.onClose(client));
    socket.on('error', (err) => {
      console.error(`[TCP] Client ${clientId} error:`, err.message);
      this.clients.delete(clientId);
    });
  }

  onData(client, data) {
    client.buffer = Buffer.concat([client.buffer, data]);

    while (client.buffer.length >= 8) {
      const packetLen = client.buffer.readInt32BE(0);
      // The client's length field counts the whole packet, header included.
      if (packetLen < 8 || packetLen > MAX_PACKET) {
        console.error(`[TCP] Client ${client.id} sent invalid packet length ${packetLen}, closing`);
        client.buffer = Buffer.alloc(0);
        client.socket.destroy();
        return;
      }
      const totalLen = packetLen;

      if (client.buffer.length < totalLen) break;

      const packet = client.buffer.subarray(4, totalLen);
      client.buffer = client.buffer.subarray(totalLen);

      try {
        this.processPacket(client, packet);
      } catch (err) {
        console.error(`[TCP] Error processing packet from client ${client.id}:`, err.message);
      }
    }
  }

  // Client -> server packet (after the 4-byte length):
  //   int64 timestamp ms, int32 magic (len ^ Magic ^ 0x00FE9800), int32 msgId, body
  processPacket(client, packet) {
    if (packet.length < 16) {
      console.error(`[TCP] Client ${client.id} short packet ${packet.length}B`);
      return;
    }
    const msgId = packet.readInt32BE(12);
    const body = packet.subarray(16);

    if (msgId !== 105202) console.log(`[TCP] Client ${client.id} -> MsgId: ${msgId}, bodyLen: ${body.length}`);

    const responses = this.handler.handle(client, msgId, body);
    for (const res of responses) this.sendPacket(client, res.msgId, res.body);

    // Once logged in, keep the connection alive with server heartbeats.
    if (client.roleId && !client.heartbeatTimer) {
      const beat = () => {
        const hb = this.handler.heartbeat();
        this.sendPacket(client, hb.msgId, hb.body, true);
      };
      beat();
      client.heartbeatTimer = setInterval(beat, HEARTBEAT_MS);
    }
  }

  // Server -> client packet (NetPackageHandler.DecodePackage):
  //   int32 len (counts itself + msgId + body; negative = zipped), int32 msgId, body
  sendPacket(client, msgId, body, quiet = false) {
    const data = body || Buffer.alloc(0);
    const header = Buffer.alloc(8);
    header.writeInt32BE(data.length + 8, 0);
    header.writeInt32BE(msgId, 4);
    const out = Buffer.concat([header, data]);
    if (!quiet) console.log(`[TCP] Client ${client.id} <- MsgId: ${msgId}, ${out.length}B: ${out.subarray(0, 256).toString('hex')}`);
    try {
      client.socket.write(out);
    } catch (err) {
      console.error(`[TCP] Failed to send to client ${client.id}:`, err.message);
    }
  }

  onClose(client) {
    if (client.heartbeatTimer) clearInterval(client.heartbeatTimer);
    console.log(`[TCP] Client ${client.id} disconnected`);
    this.clients.delete(client.id);
  }

  broadcast(serverId, msgId, data, excludeClientId) {
    for (const [id, client] of this.clients) {
      if (client.serverId === serverId && id !== excludeClientId) {
        this.sendPacket(client, msgId, data);
      }
    }
  }
}

module.exports = { TcpGameServer };
