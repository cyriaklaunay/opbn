const net = require('net');
const { ByteBuffer } = require('./byte-buffer');
const { MessageHandler } = require('./message-handler');

const MAX_PACKET = 1024 * 1024;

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
    // Raw dump so the real client protocol can be reverse engineered from Railway logs.
    console.log(`[TCP] Client ${client.id} RAW ${data.length}B: ${data.subarray(0, 512).toString('hex')}`);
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

  processPacket(client, packet) {
    const msgId = packet.readInt32BE(0);
    const body = packet.subarray(4);

    console.log(`[TCP] Client ${client.id} -> MsgId: ${msgId}, bodyLen: ${body.length}`);

    const response = this.handler.handle(client, msgId, body);
    if (response) {
      this.sendPacket(client, response.msgId, response.data);
    }
  }

  sendPacket(client, msgId, data) {
    const buf = new ByteBuffer();
    buf.writeInt32(msgId);
    if (data) {
      if (Buffer.isBuffer(data)) {
        buf.writeRaw(data);
      } else {
        buf.writeString(JSON.stringify(data));
      }
    }

    const body = buf.toBuffer();
    const header = Buffer.alloc(4);
    header.writeInt32BE(body.length, 0);

    try {
      client.socket.write(Buffer.concat([header, body]));
    } catch (err) {
      console.error(`[TCP] Failed to send to client ${client.id}:`, err.message);
    }
  }

  onClose(client) {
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
