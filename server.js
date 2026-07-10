const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

// ==========================================
// STATIC FILE SERVER
// ==========================================
const MIME_TYPES = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
};

function serveStatic(req, res) {
  let filePath = path.join(__dirname, 'public', req.url === '/' ? 'index.html' : req.url);
  const ext = path.extname(filePath);
  const contentType = MIME_TYPES[ext] || 'application/octet-stream';

  fs.readFile(filePath, (err, data) => {
    if (err) {
      res.writeHead(404);
      res.end('Not found');
      return;
    }
    res.writeHead(200, { 'Content-Type': contentType });
    res.end(data);
  });
}

// ==========================================
// WEBSOCKET SERVER (RFC 6455)
// ==========================================
const clients = new Map(); // socket -> playerId
const players = {};

const SPAWN_POINTS = [
  { x: 0, y: 1.5, z: 0 },
  { x: 10, y: 1.5, z: 10 },
  { x: -10, y: 1.5, z: -10 },
  { x: 10, y: 1.5, z: -10 },
  { x: -10, y: 1.5, z: 10 },
  { x: 5, y: 1.5, z: -5 },
  { x: -5, y: 1.5, z: 5 },
  { x: 0, y: 1.5, z: 12 },
];


function getRandomSpawn() {
  return SPAWN_POINTS[Math.floor(Math.random() * SPAWN_POINTS.length)];
}

function generateId() {
  return crypto.randomBytes(8).toString('hex');
}

function getMapData() {
  return {
    walls: [
      { x: 0, y: 2, z: -20, width: 40, height: 4, depth: 1 },
      { x: 0, y: 2, z: 20, width: 40, height: 4, depth: 1 },
      { x: -20, y: 2, z: 0, width: 1, height: 4, depth: 40 },
      { x: 20, y: 2, z: 0, width: 1, height: 4, depth: 40 },
      { x: 5, y: 1.5, z: 5, width: 4, height: 3, depth: 0.5 },
      { x: -5, y: 1.5, z: -5, width: 4, height: 3, depth: 0.5 },
      { x: -7, y: 1.5, z: 7, width: 0.5, height: 3, depth: 4 },
      { x: 7, y: 1.5, z: -7, width: 0.5, height: 3, depth: 4 },
      { x: 0, y: 1.5, z: -10, width: 6, height: 3, depth: 0.5 },
      { x: 0, y: 1.5, z: 10, width: 6, height: 3, depth: 0.5 },
      { x: 12, y: 1.5, z: 3, width: 0.5, height: 3, depth: 6 },
      { x: -12, y: 1.5, z: -3, width: 0.5, height: 3, depth: 6 },
    ],
    crates: [
      { x: 3, y: 0.75, z: -3, size: 1.5 },
      { x: -3, y: 0.75, z: 3, size: 1.5 },
      { x: 8, y: 0.75, z: 8, size: 1.5 },
      { x: -8, y: 0.75, z: -8, size: 1.5 },
      { x: 0, y: 0.75, z: 0, size: 1.5 },
      { x: 15, y: 0.75, z: 0, size: 1.5 },
      { x: -15, y: 0.75, z: 0, size: 1.5 },
      { x: 0, y: 0.75, z: 15, size: 1.5 },
      { x: 0, y: 0.75, z: -15, size: 1.5 },
      { x: -10, y: 0.75, z: 12, size: 1.5 },
      { x: 10, y: 0.75, z: -12, size: 1.5 },
    ],
    platforms: [
      { x: 10, y: 1, z: 0, width: 4, height: 0.3, depth: 4 },
      { x: -10, y: 1, z: 0, width: 4, height: 0.3, depth: 4 },
      { x: 0, y: 2, z: 7, width: 3, height: 0.3, depth: 3 },
    ],
  };
}


function getScoreboard() {
  return Object.values(players).map((p) => ({
    id: p.id,
    username: p.username,
    kills: p.kills,
    deaths: p.deaths,
    health: p.health,
  }));
}

// WebSocket frame encoding
function encodeFrame(data) {
  const json = JSON.stringify(data);
  const payload = Buffer.from(json, 'utf8');
  const length = payload.length;

  let frame;
  if (length < 126) {
    frame = Buffer.alloc(2 + length);
    frame[0] = 0x81; // FIN + text opcode
    frame[1] = length;
    payload.copy(frame, 2);
  } else if (length < 65536) {
    frame = Buffer.alloc(4 + length);
    frame[0] = 0x81;
    frame[1] = 126;
    frame.writeUInt16BE(length, 2);
    payload.copy(frame, 4);
  } else {
    frame = Buffer.alloc(10 + length);
    frame[0] = 0x81;
    frame[1] = 127;
    frame.writeBigUInt64BE(BigInt(length), 2);
    payload.copy(frame, 10);
  }
  return frame;
}

function decodeFrame(buffer) {
  if (buffer.length < 2) return null;

  const secondByte = buffer[1];
  const isMasked = (secondByte & 0x80) !== 0;
  let payloadLength = secondByte & 0x7f;
  let offset = 2;

  if (payloadLength === 126) {
    payloadLength = buffer.readUInt16BE(2);
    offset = 4;
  } else if (payloadLength === 127) {
    payloadLength = Number(buffer.readBigUInt64BE(2));
    offset = 10;
  }

  let mask = null;
  if (isMasked) {
    mask = buffer.slice(offset, offset + 4);
    offset += 4;
  }

  const payload = buffer.slice(offset, offset + payloadLength);
  if (isMasked && mask) {
    for (let i = 0; i < payload.length; i++) {
      payload[i] ^= mask[i % 4];
    }
  }

  return payload.toString('utf8');
}


function broadcast(data, excludeSocket = null) {
  const frame = encodeFrame(data);
  for (const [socket, playerId] of clients) {
    if (socket !== excludeSocket && !socket.destroyed) {
      socket.write(frame);
    }
  }
}

function sendTo(socket, data) {
  if (!socket.destroyed) {
    socket.write(encodeFrame(data));
  }
}

function broadcastAll(data) {
  const frame = encodeFrame(data);
  for (const [socket] of clients) {
    if (!socket.destroyed) {
      socket.write(frame);
    }
  }
}

// ==========================================
// GAME LOGIC HANDLERS
// ==========================================
function handleMessage(socket, message) {
  let data;
  try {
    data = JSON.parse(message);
  } catch (e) {
    return;
  }

  const playerId = clients.get(socket);
  if (!playerId) return;

  switch (data.type) {
    case 'playerMove':
      if (players[playerId]) {
        players[playerId].x = data.x;
        players[playerId].y = data.y;
        players[playerId].z = data.z;
        players[playerId].rotationX = data.rotationX;
        players[playerId].rotationY = data.rotationY;
        broadcast({
          type: 'playerMoved',
          id: playerId,
          x: data.x, y: data.y, z: data.z,
          rotationX: data.rotationX,
          rotationY: data.rotationY,
        }, socket);
      }
      break;


    case 'playerShoot':
      broadcast({
        type: 'playerShot',
        id: playerId,
        origin: data.origin,
        direction: data.direction,
      }, socket);
      break;

    case 'playerHit':
      const targetId = data.targetId;
      const damage = data.damage || 25;

      if (players[targetId]) {
        players[targetId].health -= damage;

        if (players[targetId].health <= 0) {
          players[targetId].health = 0;
          players[targetId].deaths += 1;
          if (players[playerId]) {
            players[playerId].kills += 1;
          }

          broadcastAll({
            type: 'playerKilled',
            killerId: playerId,
            killerName: players[playerId]?.username || 'Unknown',
            victimId: targetId,
            victimName: players[targetId].username,
          });

          // Respawn after 3 seconds
          setTimeout(() => {
            if (players[targetId]) {
              const respawn = getRandomSpawn();
              players[targetId].health = 100;
              players[targetId].x = respawn.x;
              players[targetId].y = respawn.y;
              players[targetId].z = respawn.z;

              // Find target socket
              for (const [s, id] of clients) {
                if (id === targetId) {
                  sendTo(s, {
                    type: 'respawn',
                    x: respawn.x, y: respawn.y, z: respawn.z,
                    health: 100,
                  });
                  break;
                }
              }
              broadcastAll({ type: 'playerRespawned', id: targetId });
            }
          }, 3000);
        }


        // Send damage to target
        for (const [s, id] of clients) {
          if (id === targetId) {
            sendTo(s, {
              type: 'damaged',
              health: players[targetId].health,
              attackerId: playerId,
            });
            break;
          }
        }

        // Hit confirmation to shooter
        sendTo(socket, { type: 'hitConfirmed', targetId, damage });

        // Update scoreboard
        broadcastAll({ type: 'scoreUpdate', scores: getScoreboard() });
      }
      break;

    case 'setUsername':
      if (players[playerId]) {
        players[playerId].username = (data.username || 'Player').slice(0, 16);
        broadcastAll({ type: 'scoreUpdate', scores: getScoreboard() });
      }
      break;
  }
}


// ==========================================
// HTTP + WEBSOCKET SERVER
// ==========================================
const server = http.createServer((req, res) => {
  serveStatic(req, res);
});

server.on('upgrade', (req, socket, head) => {
  // WebSocket handshake
  const key = req.headers['sec-websocket-key'];
  const acceptKey = crypto
    .createHash('sha1')
    .update(key + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11')
    .digest('base64');

  socket.write(
    'HTTP/1.1 101 Switching Protocols\r\n' +
    'Upgrade: websocket\r\n' +
    'Connection: Upgrade\r\n' +
    `Sec-WebSocket-Accept: ${acceptKey}\r\n` +
    '\r\n'
  );

  // Create player
  const playerId = generateId();
  const spawn = getRandomSpawn();
  players[playerId] = {
    id: playerId,
    x: spawn.x, y: spawn.y, z: spawn.z,
    rotationX: 0, rotationY: 0,
    health: 100, kills: 0, deaths: 0,
    username: `Player_${playerId.slice(0, 4)}`,
  };

  clients.set(socket, playerId);
  console.log(`Player connected: ${playerId} (${Object.keys(players).length} players total)`);

  // Send init data
  sendTo(socket, {
    type: 'init',
    id: playerId,
    players: players,
    mapData: getMapData(),
  });

  // Notify others
  broadcast({ type: 'playerJoined', player: players[playerId] }, socket);


  // Handle incoming data
  let buffer = Buffer.alloc(0);
  socket.on('data', (chunk) => {
    buffer = Buffer.concat([buffer, chunk]);

    // Process all complete frames in buffer
    while (buffer.length >= 2) {
      const opcode = buffer[0] & 0x0f;

      // Connection close
      if (opcode === 0x08) {
        socket.end();
        return;
      }

      // Ping - respond with pong
      if (opcode === 0x09) {
        const pong = Buffer.from([0x8A, 0x00]);
        socket.write(pong);
        buffer = buffer.slice(2);
        continue;
      }

      let payloadLength = buffer[1] & 0x7f;
      let offset = 2;

      if (payloadLength === 126) {
        if (buffer.length < 4) break;
        payloadLength = buffer.readUInt16BE(2);
        offset = 4;
      } else if (payloadLength === 127) {
        if (buffer.length < 10) break;
        payloadLength = Number(buffer.readBigUInt64BE(2));
        offset = 10;
      }

      const isMasked = (buffer[1] & 0x80) !== 0;
      if (isMasked) offset += 4;

      const totalLength = offset + payloadLength;
      if (buffer.length < totalLength) break;

      const frameData = buffer.slice(0, totalLength);
      buffer = buffer.slice(totalLength);

      if (opcode === 0x01) { // Text frame
        const message = decodeFrame(frameData);
        if (message) {
          handleMessage(socket, message);
        }
      }
    }
  });


  socket.on('close', () => {
    const id = clients.get(socket);
    if (id) {
      console.log(`Player disconnected: ${id}`);
      delete players[id];
      clients.delete(socket);
      broadcastAll({ type: 'playerLeft', id });
      broadcastAll({ type: 'scoreUpdate', scores: getScoreboard() });
    }
  });

  socket.on('error', (err) => {
    const id = clients.get(socket);
    if (id) {
      delete players[id];
      clients.delete(socket);
      broadcastAll({ type: 'playerLeft', id });
    }
  });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
  console.log(`
  ========================================
  🎮 FRAGZONE - FPS Multiplayer Server
  ========================================
  
  Server running on port ${PORT}
  Open: http://localhost:${PORT}
  
  Players connected: 0
  ========================================
  `);
});
