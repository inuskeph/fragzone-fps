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
  '.ogg': 'audio/ogg',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
};

function serveStatic(req, res) {
  let filePath = path.join(__dirname, 'public', req.url === '/' ? 'index.html' : req.url);
  const ext = path.extname(filePath);
  const contentType = MIME_TYPES[ext] || 'application/octet-stream';
  fs.readFile(filePath, (err, data) => {
    if (err) { res.writeHead(404); res.end('Not found'); return; }
    res.writeHead(200, { 'Content-Type': contentType });
    res.end(data);
  });
}


// ==========================================
// WEAPONS DATA
// ==========================================
const WEAPONS = {
  pistol:  { name: 'Pistol',  damage: 20, fireRate: 400, ammo: 12, maxAmmo: 12, reloadTime: 1500, spread: 0.01 },
  smg:     { name: 'SMG',     damage: 15, fireRate: 80,  ammo: 35, maxAmmo: 35, reloadTime: 2000, spread: 0.04 },
  shotgun: { name: 'Shotgun', damage: 12, fireRate: 800, ammo: 8,  maxAmmo: 8,  reloadTime: 2500, spread: 0.1, pellets: 6 },
  sniper:  { name: 'Sniper',  damage: 75, fireRate: 1200,ammo: 5,  maxAmmo: 5,  reloadTime: 3000, spread: 0.0 },
  rocket:  { name: 'Rocket Launcher', damage: 100, fireRate: 1500, ammo: 3, maxAmmo: 3, reloadTime: 3500, spread: 0.0, explosive: true, splashRadius: 5 },
};

// ==========================================
// POWER-UPS
// ==========================================
const POWERUP_TYPES = {
  health:  { name: 'Health Pack', color: 0x00ff00, effect: 'health', value: 50 },
  shield:  { name: 'Shield',     color: 0x00bfff, effect: 'shield', value: 50 },
  speed:   { name: 'Speed Boost',color: 0xffff00, effect: 'speed',  duration: 8000, multiplier: 1.8 },
  damage:  { name: 'Double Damage', color: 0xff0000, effect: 'damage', duration: 10000, multiplier: 2 },
  ammo:    { name: 'Ammo Crate', color: 0xff8800, effect: 'ammo', value: 999 },
};


const POWERUP_SPAWN_POINTS = [
  { x: 0, y: 1, z: 0, type: 'health' },
  { x: 12, y: 1, z: 12, type: 'shield' },
  { x: -12, y: 1, z: -12, type: 'speed' },
  { x: 12, y: 1, z: -12, type: 'damage' },
  { x: -12, y: 1, z: 12, type: 'ammo' },
  { x: 0, y: 4, z: 0, type: 'damage' },
  { x: 6, y: 1, z: -15, type: 'health' },
  { x: -6, y: 1, z: 15, type: 'ammo' },
  { x: 15, y: 1, z: 6, type: 'shield' },
  { x: -15, y: 1, z: -6, type: 'speed' },
];

let powerups = {}; // id -> { id, type, x, y, z, active, respawnTimer }
let nextPowerupId = 0;

function initPowerups() {
  POWERUP_SPAWN_POINTS.forEach((sp) => {
    const id = `pu_${nextPowerupId++}`;
    powerups[id] = { id, type: sp.type, x: sp.x, y: sp.y, z: sp.z, active: true };
  });
}

function respawnPowerup(id) {
  setTimeout(() => {
    if (powerups[id]) {
      powerups[id].active = true;
      broadcastAll({ type: 'powerupSpawned', powerup: powerups[id] });
    }
  }, 15000); // 15 second respawn
}

initPowerups();


// ==========================================
// GAME STATE
// ==========================================
const clients = new Map();
const players = {};

const SPAWN_POINTS = [
  { x: 0, y: 1.5, z: -16 },
  { x: 0, y: 1.5, z: 16 },
  { x: 16, y: 1.5, z: 0 },
  { x: -16, y: 1.5, z: 0 },
  { x: 12, y: 1.5, z: 12 },
  { x: -12, y: 1.5, z: -12 },
  { x: 12, y: 1.5, z: -12 },
  { x: -12, y: 1.5, z: 12 },
  { x: 0, y: 4.5, z: 0 },
  { x: 8, y: 1.5, z: -8 },
];

function getRandomSpawn() {
  return SPAWN_POINTS[Math.floor(Math.random() * SPAWN_POINTS.length)];
}

function generateId() {
  return crypto.randomBytes(8).toString('hex');
}


// ==========================================
// MAP DATA - Multi-level arena
// ==========================================
function getMapData() {
  return {
    walls: [
      // Outer walls (larger arena: 50x50)
      { x: 0, y: 2.5, z: -25, width: 50, height: 5, depth: 1, color: 0x4a4a5a },
      { x: 0, y: 2.5, z: 25, width: 50, height: 5, depth: 1, color: 0x4a4a5a },
      { x: -25, y: 2.5, z: 0, width: 1, height: 5, depth: 50, color: 0x4a4a5a },
      { x: 25, y: 2.5, z: 0, width: 1, height: 5, depth: 50, color: 0x4a4a5a },
      // Central structure (tower base)
      { x: 2, y: 1.5, z: 2, width: 0.5, height: 3, depth: 4, color: 0x666688 },
      { x: -2, y: 1.5, z: 2, width: 0.5, height: 3, depth: 4, color: 0x666688 },
      { x: 0, y: 1.5, z: 4, width: 4, height: 3, depth: 0.5, color: 0x666688 },
      // West building
      { x: -15, y: 2, z: -5, width: 6, height: 4, depth: 0.5, color: 0x5a5a6a },
      { x: -15, y: 2, z: 5, width: 6, height: 4, depth: 0.5, color: 0x5a5a6a },
      { x: -18, y: 2, z: 0, width: 0.5, height: 4, depth: 10, color: 0x5a5a6a },
      // East building
      { x: 15, y: 2, z: -5, width: 6, height: 4, depth: 0.5, color: 0x5a5a6a },
      { x: 15, y: 2, z: 5, width: 6, height: 4, depth: 0.5, color: 0x5a5a6a },
      { x: 18, y: 2, z: 0, width: 0.5, height: 4, depth: 10, color: 0x5a5a6a },
      // North sniper wall
      { x: -8, y: 2, z: -15, width: 8, height: 4, depth: 0.5, color: 0x555577 },
      { x: 8, y: 2, z: -15, width: 8, height: 4, depth: 0.5, color: 0x555577 },
      // South cover walls
      { x: -6, y: 1.5, z: 12, width: 0.5, height: 3, depth: 5, color: 0x555577 },
      { x: 6, y: 1.5, z: 12, width: 0.5, height: 3, depth: 5, color: 0x555577 },
      // Mid barriers
      { x: -8, y: 1, z: 0, width: 3, height: 2, depth: 0.5, color: 0x777799 },
      { x: 8, y: 1, z: 0, width: 3, height: 2, depth: 0.5, color: 0x777799 },
      { x: 0, y: 1, z: -8, width: 0.5, height: 2, depth: 3, color: 0x777799 },
      { x: 0, y: 1, z: 8, width: 0.5, height: 2, depth: 3, color: 0x777799 },
    ],
    crates: [
      { x: 5, y: 0.75, z: -5, size: 1.5 },
      { x: -5, y: 0.75, z: 5, size: 1.5 },
      { x: 10, y: 0.75, z: 10, size: 1.5 },
      { x: -10, y: 0.75, z: -10, size: 1.5 },
      { x: 20, y: 0.75, z: 0, size: 1.5 },
      { x: -20, y: 0.75, z: 0, size: 1.5 },
      { x: 0, y: 0.75, z: 20, size: 1.5 },
      { x: 0, y: 0.75, z: -20, size: 1.5 },
      { x: -15, y: 0.75, z: 0, size: 1.5 },
      { x: 15, y: 0.75, z: 0, size: 1.5 },
      { x: 7, y: 0.75, z: -18, size: 1.5 },
      { x: -7, y: 0.75, z: 18, size: 1.5 },
      { x: 18, y: 0.75, z: 7, size: 1.5 },
      { x: -18, y: 0.75, z: -7, size: 1.5 },
    ],
    platforms: [
      // Central elevated platform (tower top)
      { x: 0, y: 3, z: 0, width: 5, height: 0.3, depth: 5, color: 0x8888aa },
      // Ramp to central platform
      { x: 0, y: 1.5, z: -2.5, width: 2, height: 0.2, depth: 5, color: 0x666688, ramp: true },
      // West sniper perch
      { x: -15, y: 3.5, z: 0, width: 5, height: 0.3, depth: 4, color: 0x7777aa },
      // East sniper perch
      { x: 15, y: 3.5, z: 0, width: 5, height: 0.3, depth: 4, color: 0x7777aa },
      // North elevated walkway
      { x: 0, y: 2.5, z: -15, width: 16, height: 0.3, depth: 2, color: 0x6666aa },
      // South platforms
      { x: -6, y: 2, z: 15, width: 4, height: 0.3, depth: 3, color: 0x6666aa },
      { x: 6, y: 2, z: 15, width: 4, height: 0.3, depth: 3, color: 0x6666aa },
      // Jump pads (small elevated)
      { x: -10, y: 0.5, z: -10, width: 2, height: 0.2, depth: 2, color: 0xaaaa00 },
      { x: 10, y: 0.5, z: 10, width: 2, height: 0.2, depth: 2, color: 0xaaaa00 },
      // Connector bridges
      { x: -8, y: 3, z: -15, width: 2, height: 0.3, depth: 2, color: 0x8888cc },
      { x: 8, y: 3, z: -15, width: 2, height: 0.3, depth: 2, color: 0x8888cc },
    ],
    ramps: [
      { x: -15, y: 0, z: -3, width: 2, depth: 4, height: 3.5, direction: 'z+', color: 0x666688 },
      { x: 15, y: 0, z: 3, width: 2, depth: 4, height: 3.5, direction: 'z-', color: 0x666688 },
      { x: -2, y: 0, z: -4, width: 2, depth: 4, height: 3, direction: 'z+', color: 0x666688 },
    ],
    weaponSpawns: [
      { x: 0, y: 3.5, z: 0, weapon: 'sniper' },
      { x: -15, y: 4, z: 0, weapon: 'rocket' },
      { x: 15, y: 4, z: 0, weapon: 'shotgun' },
      { x: 0, y: 1, z: -15, weapon: 'smg' },
      { x: 0, y: 1, z: 15, weapon: 'smg' },
      { x: -10, y: 1, z: 10, weapon: 'shotgun' },
      { x: 10, y: 1, z: -10, weapon: 'sniper' },
    ],
  };
}


// ==========================================
// UTILITY FUNCTIONS
// ==========================================
function getScoreboard() {
  return Object.values(players).map((p) => ({
    id: p.id, username: p.username,
    kills: p.kills, deaths: p.deaths, health: p.health,
  }));
}

function encodeFrame(data) {
  const json = JSON.stringify(data);
  const payload = Buffer.from(json, 'utf8');
  const length = payload.length;
  let frame;
  if (length < 126) {
    frame = Buffer.alloc(2 + length);
    frame[0] = 0x81; frame[1] = length;
    payload.copy(frame, 2);
  } else if (length < 65536) {
    frame = Buffer.alloc(4 + length);
    frame[0] = 0x81; frame[1] = 126;
    frame.writeUInt16BE(length, 2);
    payload.copy(frame, 4);
  } else {
    frame = Buffer.alloc(10 + length);
    frame[0] = 0x81; frame[1] = 127;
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
  if (payloadLength === 126) { payloadLength = buffer.readUInt16BE(2); offset = 4; }
  else if (payloadLength === 127) { payloadLength = Number(buffer.readBigUInt64BE(2)); offset = 10; }
  let mask = null;
  if (isMasked) { mask = buffer.slice(offset, offset + 4); offset += 4; }
  const payload = buffer.slice(offset, offset + payloadLength);
  if (isMasked && mask) { for (let i = 0; i < payload.length; i++) payload[i] ^= mask[i % 4]; }
  return payload.toString('utf8');
}

function broadcast(data, excludeSocket = null) {
  const frame = encodeFrame(data);
  for (const [socket] of clients) {
    if (socket !== excludeSocket && !socket.destroyed) socket.write(frame);
  }
}
function sendTo(socket, data) { if (!socket.destroyed) socket.write(encodeFrame(data)); }
function broadcastAll(data) {
  const frame = encodeFrame(data);
  for (const [socket] of clients) { if (!socket.destroyed) socket.write(frame); }
}


// ==========================================
// MESSAGE HANDLER
// ==========================================
function handleMessage(socket, message) {
  let data;
  try { data = JSON.parse(message); } catch (e) { return; }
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
          type: 'playerMoved', id: playerId,
          x: data.x, y: data.y, z: data.z,
          rotationX: data.rotationX, rotationY: data.rotationY,
          weapon: players[playerId].weapon,
        }, socket);
      }
      break;

    case 'playerShoot':
      broadcast({
        type: 'playerShot', id: playerId,
        origin: data.origin, direction: data.direction,
        weapon: data.weapon,
      }, socket);
      break;

    case 'switchWeapon':
      if (players[playerId]) {
        players[playerId].weapon = data.weapon;
        broadcast({ type: 'playerSwitchedWeapon', id: playerId, weapon: data.weapon }, socket);
      }
      break;


    case 'playerHit':
      const targetId = data.targetId;
      let damage = data.damage || 25;
      // Double damage power-up
      if (players[playerId] && players[playerId].doubleDamage) damage *= 2;

      if (players[targetId]) {
        // Shield absorbs damage first
        if (players[targetId].shield > 0) {
          const shieldDmg = Math.min(players[targetId].shield, damage);
          players[targetId].shield -= shieldDmg;
          damage -= shieldDmg;
        }
        players[targetId].health -= damage;

        if (players[targetId].health <= 0) {
          players[targetId].health = 0;
          players[targetId].deaths += 1;
          if (players[playerId]) players[playerId].kills += 1;

          broadcastAll({
            type: 'playerKilled',
            killerId: playerId,
            killerName: players[playerId]?.username || 'Unknown',
            victimId: targetId,
            victimName: players[targetId].username,
            weapon: data.weapon || 'pistol',
          });

          // Respawn after 3 seconds
          setTimeout(() => {
            if (players[targetId]) {
              const respawn = getRandomSpawn();
              players[targetId].health = 100;
              players[targetId].shield = 0;
              players[targetId].x = respawn.x;
              players[targetId].y = respawn.y;
              players[targetId].z = respawn.z;
              players[targetId].weapon = 'pistol';
              for (const [s, id] of clients) {
                if (id === targetId) {
                  sendTo(s, { type: 'respawn', x: respawn.x, y: respawn.y, z: respawn.z, health: 100 });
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
            sendTo(s, { type: 'damaged', health: players[targetId].health, shield: players[targetId].shield, attackerId: playerId });
            break;
          }
        }
        sendTo(socket, { type: 'hitConfirmed', targetId, damage: data.damage });
        broadcastAll({ type: 'scoreUpdate', scores: getScoreboard() });
      }
      break;


    case 'pickupPowerup':
      const puId = data.powerupId;
      if (powerups[puId] && powerups[puId].active && players[playerId]) {
        powerups[puId].active = false;
        const pu = powerups[puId];
        const puType = POWERUP_TYPES[pu.type];

        // Apply effect
        switch (puType.effect) {
          case 'health':
            players[playerId].health = Math.min(100, players[playerId].health + puType.value);
            break;
          case 'shield':
            players[playerId].shield = Math.min(100, (players[playerId].shield || 0) + puType.value);
            break;
          case 'speed':
            players[playerId].speedBoost = true;
            players[playerId].speedMultiplier = puType.multiplier;
            setTimeout(() => {
              if (players[playerId]) { players[playerId].speedBoost = false; players[playerId].speedMultiplier = 1; }
              sendTo(socket, { type: 'powerupExpired', effect: 'speed' });
            }, puType.duration);
            break;
          case 'damage':
            players[playerId].doubleDamage = true;
            setTimeout(() => {
              if (players[playerId]) players[playerId].doubleDamage = false;
              sendTo(socket, { type: 'powerupExpired', effect: 'damage' });
            }, puType.duration);
            break;
          case 'ammo':
            // Client handles ammo refill
            break;
        }

        // Notify everyone
        broadcastAll({ type: 'powerupCollected', powerupId: puId, playerId, effect: puType.effect });
        sendTo(socket, {
          type: 'powerupApplied', effect: puType.effect,
          health: players[playerId].health, shield: players[playerId].shield,
          duration: puType.duration || 0, value: puType.value || 0,
        });

        // Respawn powerup
        respawnPowerup(puId);
      }
      break;

    case 'pickupWeapon':
      if (players[playerId]) {
        players[playerId].weapon = data.weapon;
        sendTo(socket, { type: 'weaponPickedUp', weapon: data.weapon });
        broadcast({ type: 'playerSwitchedWeapon', id: playerId, weapon: data.weapon }, socket);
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
const server = http.createServer((req, res) => { serveStatic(req, res); });

server.on('upgrade', (req, socket, head) => {
  const key = req.headers['sec-websocket-key'];
  const acceptKey = crypto.createHash('sha1').update(key + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
  socket.write(
    'HTTP/1.1 101 Switching Protocols\r\n' +
    'Upgrade: websocket\r\nConnection: Upgrade\r\n' +
    `Sec-WebSocket-Accept: ${acceptKey}\r\n\r\n`
  );

  const playerId = generateId();
  const spawn = getRandomSpawn();
  players[playerId] = {
    id: playerId, x: spawn.x, y: spawn.y, z: spawn.z,
    rotationX: 0, rotationY: 0,
    health: 100, shield: 0, kills: 0, deaths: 0,
    username: `Player_${playerId.slice(0, 4)}`,
    weapon: 'pistol', speedBoost: false, speedMultiplier: 1, doubleDamage: false,
  };

  clients.set(socket, playerId);
  console.log(`Player connected: ${playerId} (${Object.keys(players).length} total)`);

  sendTo(socket, {
    type: 'init', id: playerId, players, mapData: getMapData(),
    powerups: Object.values(powerups).filter(p => p.active),
    weapons: WEAPONS,
  });
  broadcast({ type: 'playerJoined', player: players[playerId] }, socket);


  let buffer = Buffer.alloc(0);
  socket.on('data', (chunk) => {
    buffer = Buffer.concat([buffer, chunk]);
    while (buffer.length >= 2) {
      const opcode = buffer[0] & 0x0f;
      if (opcode === 0x08) { socket.end(); return; }
      if (opcode === 0x09) { socket.write(Buffer.from([0x8A, 0x00])); buffer = buffer.slice(2); continue; }
      let payloadLength = buffer[1] & 0x7f;
      let offset = 2;
      if (payloadLength === 126) { if (buffer.length < 4) break; payloadLength = buffer.readUInt16BE(2); offset = 4; }
      else if (payloadLength === 127) { if (buffer.length < 10) break; payloadLength = Number(buffer.readBigUInt64BE(2)); offset = 10; }
      const isMasked = (buffer[1] & 0x80) !== 0;
      if (isMasked) offset += 4;
      const totalLength = offset + payloadLength;
      if (buffer.length < totalLength) break;
      const frameData = buffer.slice(0, totalLength);
      buffer = buffer.slice(totalLength);
      if (opcode === 0x01) { const message = decodeFrame(frameData); if (message) handleMessage(socket, message); }
    }
  });

  socket.on('close', () => {
    const id = clients.get(socket);
    if (id) { console.log(`Player disconnected: ${id}`); delete players[id]; clients.delete(socket); broadcastAll({ type: 'playerLeft', id }); broadcastAll({ type: 'scoreUpdate', scores: getScoreboard() }); }
  });
  socket.on('error', () => {
    const id = clients.get(socket);
    if (id) { delete players[id]; clients.delete(socket); broadcastAll({ type: 'playerLeft', id }); }
  });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
  console.log(`\n  ========================================`);
  console.log(`  FRAGZONE v2.0 - FPS Multiplayer Server`);
  console.log(`  ========================================`);
  console.log(`  Server: http://localhost:${PORT}`);
  console.log(`  Features: 5 weapons, power-ups, new map`);
  console.log(`  ========================================\n`);
});
