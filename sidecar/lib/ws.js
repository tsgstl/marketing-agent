/**
 * 极简 WebSocket 服务端（RFC 6455 子集）：
 * 仅支持文本帧、close、ping/pong，足够推送任务进度。
 * 不引 ws 包，避免原生依赖。
 */
const crypto = require('crypto');

const GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';

function acceptKey(key) {
  return crypto
    .createHash('sha1')
    .update(key + GUID)
    .digest('base64');
}

/** 服务端 → 客户端：文本帧（不掩码） */
function encodeFrame(payloadStr) {
  const payload = Buffer.from(payloadStr, 'utf8');
  const len = payload.length;
  let header;

  if (len < 126) {
    header = Buffer.alloc(2);
    header[1] = len;
  } else if (len < 65536) {
    header = Buffer.alloc(4);
    header[1] = 126;
    header.writeUInt16BE(len, 2);
  } else {
    header = Buffer.alloc(10);
    header[1] = 127;
    header.writeBigUInt64BE(BigInt(len), 2);
  }
  header[0] = 0x81; // FIN + text
  return Buffer.concat([header, payload]);
}

function decodeFrame(buf) {
  if (buf.length < 2) return null;
  const opcode = buf[0] & 0x0f;
  const masked = (buf[1] & 0x80) === 0x80;
  let len = buf[1] & 0x7f;
  let offset = 2;

  if (len === 126) {
    if (buf.length < 4) return null;
    len = buf.readUInt16BE(2);
    offset = 4;
  } else if (len === 127) {
    if (buf.length < 10) return null;
    len = Number(buf.readBigUInt64BE(2));
    offset = 10;
  }

  let mask = null;
  if (masked) {
    if (buf.length < offset + 4) return null;
    mask = buf.slice(offset, offset + 4);
    offset += 4;
  }

  if (buf.length < offset + len) return null;

  const data = Buffer.from(buf.slice(offset, offset + len));
  if (mask) for (let i = 0; i < data.length; i++) data[i] ^= mask[i % 4];

  return { opcode, data, consumed: offset + len };
}

/**
 * 升级连接。
 * @returns {{ send(obj):void, close():void, onMessage:Function }}
 */
function upgrade(req, socket) {
  const key = req.headers['sec-websocket-key'];
  const www = crypto
    .createHash('sha1')
    .update(key + GUID)
    .digest('base64');

  socket.write(
    'HTTP/1.1 101 Switching Protocols\r\n' +
      'Upgrade: websocket\r\n' +
      'Connection: Upgrade\r\n' +
      `Sec-WebSocket-Accept: ${www}\r\n\r\n`
  );

  let buffer = Buffer.alloc(0);
  let closed = false;
  const messageHandlers = [];

  socket.on('data', (chunk) => {
    buffer = Buffer.concat([buffer, chunk]);
    for (;;) {
      const frame = decodeFrame(buffer);
      if (!frame) break;
      buffer = buffer.slice(frame.consumed);

      if (frame.opcode === 0x8) {
        closed = true;
        try {
          socket.end(Buffer.from([0x88, 0x00]));
        } catch {
          /* ignore */
        }
        return;
      }
      if (frame.opcode === 0x9) {
        try {
          socket.write(Buffer.from([0x8a, 0x00]));
        } catch {
          /* ignore */
        }
        continue;
      }
      if (frame.opcode === 0x1) {
        const text = frame.data.toString('utf8');
        let parsed = text;
        try {
          parsed = JSON.parse(text);
        } catch {
          /* 保留原文 */
        }
        messageHandlers.forEach((fn) => {
          try {
            fn(parsed);
          } catch {
            /* ignore */
          }
        });
      }
    }
  });

  socket.on('error', () => {
    closed = true;
  });
  socket.on('close', () => {
    closed = true;
  });

  return {
    send(obj) {
      if (closed) return;
      try {
        socket.write(encodeFrame(JSON.stringify(obj)));
      } catch {
        closed = true;
      }
    },
    close() {
      closed = true;
      socket.end();
    },
    onMessage(fn) {
      messageHandlers.push(fn);
    },
    get closed() {
      return closed;
    }
  };
}

module.exports = { upgrade, encodeFrame, decodeFrame, acceptKey };
