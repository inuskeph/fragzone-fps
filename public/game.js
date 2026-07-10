// ==========================================
// FRAGZONE - 3D Multiplayer FPS Game
// Built with Three.js + Socket.io
// ==========================================

// Global variables
let scene, camera, renderer, clock;
let socket;
let localPlayer = {
  velocity: new THREE.Vector3(),
  direction: new THREE.Vector3(),
  canJump: false,
  health: 100,
  ammo: 30,
  maxAmmo: 30,
  isReloading: false,
  isDead: false,
  kills: 0,
  deaths: 0,
};

let otherPlayers = {};
let mapObjects = { walls: [], crates: [], platforms: [] };
let keys = {};
let mouseDown = false;
let lastShootTime = 0;
const SHOOT_COOLDOWN = 150; // ms between shots
const MOVE_SPEED = 12;
const JUMP_FORCE = 8;
const GRAVITY = 20;
const PLAYER_HEIGHT = 1.5;
const PLAYER_RADIUS = 0.4;

let isPointerLocked = false;
let pitchObject, yawObject;
let myId = null;


// ==========================================
// INITIALIZATION
// ==========================================
function init() {
  // Scene
  scene = new THREE.Scene();
  scene.background = new THREE.Color(0x87ceeb);
  scene.fog = new THREE.Fog(0x87ceeb, 30, 80);

  // Clock
  clock = new THREE.Clock();

  // Camera setup with pitch/yaw objects for FPS control
  camera = new THREE.PerspectiveCamera(75, window.innerWidth / window.innerHeight, 0.1, 1000);

  pitchObject = new THREE.Object3D();
  pitchObject.add(camera);

  yawObject = new THREE.Object3D();
  yawObject.position.set(0, PLAYER_HEIGHT, 0);
  yawObject.add(pitchObject);
  scene.add(yawObject);

  // Renderer
  renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.setPixelRatio(window.devicePixelRatio);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  document.body.insertBefore(renderer.domElement, document.body.firstChild);
  renderer.domElement.id = 'game-canvas';


  // Lighting
  const ambientLight = new THREE.AmbientLight(0xffffff, 0.5);
  scene.add(ambientLight);

  const directionalLight = new THREE.DirectionalLight(0xffffff, 0.8);
  directionalLight.position.set(20, 30, 20);
  directionalLight.castShadow = true;
  directionalLight.shadow.mapSize.width = 2048;
  directionalLight.shadow.mapSize.height = 2048;
  directionalLight.shadow.camera.near = 0.5;
  directionalLight.shadow.camera.far = 100;
  directionalLight.shadow.camera.left = -30;
  directionalLight.shadow.camera.right = 30;
  directionalLight.shadow.camera.top = 30;
  directionalLight.shadow.camera.bottom = -30;
  scene.add(directionalLight);

  const hemisphereLight = new THREE.HemisphereLight(0x87ceeb, 0x362907, 0.3);
  scene.add(hemisphereLight);

  // Build map
  buildMap();

  // Setup controls
  setupControls();

  // Connect to server
  connectToServer();

  // Handle window resize
  window.addEventListener('resize', onWindowResize);

  // Start game loop
  animate();
}


// ==========================================
// MAP BUILDING
// ==========================================
function buildMap() {
  // Ground
  const groundGeo = new THREE.PlaneGeometry(50, 50);
  const groundMat = new THREE.MeshLambertMaterial({ color: 0x555555 });
  const ground = new THREE.Mesh(groundGeo, groundMat);
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  scene.add(ground);

  // Grid lines on ground
  const gridHelper = new THREE.GridHelper(50, 50, 0x333333, 0x333333);
  gridHelper.position.y = 0.01;
  scene.add(gridHelper);

  // Skybox elements (simple colored planes in distance)
  const skyGeo = new THREE.SphereGeometry(60, 32, 32);
  const skyMat = new THREE.MeshBasicMaterial({
    color: 0x87ceeb,
    side: THREE.BackSide,
  });
  const sky = new THREE.Mesh(skyGeo, skyMat);
  scene.add(sky);
}


function buildWalls(walls) {
  walls.forEach((wall) => {
    const geo = new THREE.BoxGeometry(wall.width, wall.height, wall.depth);
    const mat = new THREE.MeshLambertMaterial({ color: 0x666666 });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(wall.x, wall.y, wall.z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    scene.add(mesh);
    mapObjects.walls.push({
      mesh,
      minX: wall.x - wall.width / 2,
      maxX: wall.x + wall.width / 2,
      minY: wall.y - wall.height / 2,
      maxY: wall.y + wall.height / 2,
      minZ: wall.z - wall.depth / 2,
      maxZ: wall.z + wall.depth / 2,
    });
  });
}

function buildCrates(crates) {
  crates.forEach((crate) => {
    const geo = new THREE.BoxGeometry(crate.size, crate.size, crate.size);
    const mat = new THREE.MeshLambertMaterial({ color: 0x8B4513 });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(crate.x, crate.y, crate.z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    scene.add(mesh);

    // Add edge lines for visibility
    const edges = new THREE.EdgesGeometry(geo);
    const line = new THREE.LineSegments(edges, new THREE.LineBasicMaterial({ color: 0x5c3310 }));
    mesh.add(line);

    mapObjects.crates.push({
      mesh,
      minX: crate.x - crate.size / 2,
      maxX: crate.x + crate.size / 2,
      minY: crate.y - crate.size / 2,
      maxY: crate.y + crate.size / 2,
      minZ: crate.z - crate.size / 2,
      maxZ: crate.z + crate.size / 2,
    });
  });
}


function buildPlatforms(platforms) {
  platforms.forEach((plat) => {
    const geo = new THREE.BoxGeometry(plat.width, plat.height, plat.depth);
    const mat = new THREE.MeshLambertMaterial({ color: 0x444444 });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(plat.x, plat.y, plat.z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    scene.add(mesh);
    mapObjects.platforms.push({
      mesh,
      minX: plat.x - plat.width / 2,
      maxX: plat.x + plat.width / 2,
      minY: plat.y - plat.height / 2,
      maxY: plat.y + plat.height / 2,
      minZ: plat.z - plat.depth / 2,
      maxZ: plat.z + plat.depth / 2,
    });
  });
}

// ==========================================
// CONTROLS
// ==========================================
function setupControls() {
  // Pointer lock
  document.addEventListener('click', () => {
    if (!isPointerLocked && !localPlayer.isDead) {
      renderer.domElement.requestPointerLock();
    }
  });

  document.addEventListener('pointerlockchange', () => {
    isPointerLocked = document.pointerLockElement === renderer.domElement;
  });

  // Mouse move for looking
  document.addEventListener('mousemove', (e) => {
    if (!isPointerLocked) return;
    const sensitivity = 0.002;
    yawObject.rotation.y -= e.movementX * sensitivity;
    pitchObject.rotation.x -= e.movementY * sensitivity;
    pitchObject.rotation.x = Math.max(-Math.PI / 2, Math.min(Math.PI / 2, pitchObject.rotation.x));
  });


  // Mouse buttons for shooting
  document.addEventListener('mousedown', (e) => {
    if (e.button === 0) mouseDown = true;
  });
  document.addEventListener('mouseup', (e) => {
    if (e.button === 0) mouseDown = false;
  });

  // Keyboard
  document.addEventListener('keydown', (e) => {
    keys[e.code] = true;
    if (e.code === 'Tab') {
      e.preventDefault();
      document.getElementById('scoreboard').style.display = 'block';
    }
    if (e.code === 'KeyR' && !localPlayer.isReloading) {
      reload();
    }
  });

  document.addEventListener('keyup', (e) => {
    keys[e.code] = false;
    if (e.code === 'Tab') {
      document.getElementById('scoreboard').style.display = 'none';
    }
  });
}


// ==========================================
// MOVEMENT & PHYSICS
// ==========================================
function updateMovement(delta) {
  if (localPlayer.isDead) return;

  const speed = MOVE_SPEED * delta;

  // Get forward/right directions from yaw
  const forward = new THREE.Vector3(0, 0, -1);
  forward.applyQuaternion(yawObject.quaternion);
  forward.y = 0;
  forward.normalize();

  const right = new THREE.Vector3(1, 0, 0);
  right.applyQuaternion(yawObject.quaternion);
  right.y = 0;
  right.normalize();

  // Movement input
  const moveDir = new THREE.Vector3(0, 0, 0);
  if (keys['KeyW']) moveDir.add(forward);
  if (keys['KeyS']) moveDir.sub(forward);
  if (keys['KeyD']) moveDir.add(right);
  if (keys['KeyA']) moveDir.sub(right);

  if (moveDir.length() > 0) {
    moveDir.normalize();
    moveDir.multiplyScalar(speed);
  }

  // Apply gravity
  localPlayer.velocity.y -= GRAVITY * delta;

  // Jump
  if (keys['Space'] && localPlayer.canJump) {
    localPlayer.velocity.y = JUMP_FORCE;
    localPlayer.canJump = false;
  }

  // Calculate new position
  const newPos = yawObject.position.clone();
  newPos.x += moveDir.x;
  newPos.z += moveDir.z;
  newPos.y += localPlayer.velocity.y * delta;


  // Collision detection
  const colliders = [...mapObjects.walls, ...mapObjects.crates, ...mapObjects.platforms];

  // Check X movement
  let canMoveX = true;
  let canMoveZ = true;

  for (const obj of colliders) {
    // Check X axis collision
    if (
      newPos.x + PLAYER_RADIUS > obj.minX &&
      newPos.x - PLAYER_RADIUS < obj.maxX &&
      yawObject.position.z + PLAYER_RADIUS > obj.minZ &&
      yawObject.position.z - PLAYER_RADIUS < obj.maxZ &&
      newPos.y > obj.minY &&
      newPos.y - PLAYER_HEIGHT < obj.maxY
    ) {
      canMoveX = false;
    }

    // Check Z axis collision
    if (
      yawObject.position.x + PLAYER_RADIUS > obj.minX &&
      yawObject.position.x - PLAYER_RADIUS < obj.maxX &&
      newPos.z + PLAYER_RADIUS > obj.minZ &&
      newPos.z - PLAYER_RADIUS < obj.maxZ &&
      newPos.y > obj.minY &&
      newPos.y - PLAYER_HEIGHT < obj.maxY
    ) {
      canMoveZ = false;
    }
  }

  if (canMoveX) yawObject.position.x = newPos.x;
  if (canMoveZ) yawObject.position.z = newPos.z;
  yawObject.position.y = newPos.y;

  // Floor collision
  if (yawObject.position.y < PLAYER_HEIGHT) {
    yawObject.position.y = PLAYER_HEIGHT;
    localPlayer.velocity.y = 0;
    localPlayer.canJump = true;
  }

  // Map bounds
  yawObject.position.x = Math.max(-19, Math.min(19, yawObject.position.x));
  yawObject.position.z = Math.max(-19, Math.min(19, yawObject.position.z));
}


// ==========================================
// SHOOTING
// ==========================================
function shoot() {
  if (localPlayer.isDead || localPlayer.isReloading) return;
  if (localPlayer.ammo <= 0) {
    reload();
    return;
  }

  const now = Date.now();
  if (now - lastShootTime < SHOOT_COOLDOWN) return;
  lastShootTime = now;

  localPlayer.ammo--;
  updateAmmoDisplay();

  // Get shoot direction from camera
  const direction = new THREE.Vector3(0, 0, -1);
  direction.applyQuaternion(camera.getWorldQuaternion(new THREE.Quaternion()));

  const origin = new THREE.Vector3();
  camera.getWorldPosition(origin);

  // Raycast for hit detection
  const raycaster = new THREE.Raycaster(origin, direction, 0, 100);

  // Check hits against other players
  const playerMeshes = [];
  Object.keys(otherPlayers).forEach((id) => {
    if (otherPlayers[id].mesh) {
      playerMeshes.push(otherPlayers[id].mesh);
    }
  });

  const intersects = raycaster.intersectObjects(playerMeshes, true);

  if (intersects.length > 0) {
    // Find which player was hit
    let hitMesh = intersects[0].object;
    // Traverse up to find parent player mesh
    while (hitMesh.parent && !hitMesh.userData.playerId) {
      hitMesh = hitMesh.parent;
    }
    const hitPlayerId = hitMesh.userData.playerId;

    if (hitPlayerId) {
      socket.sendJSON({ type: 'playerHit', targetId: hitPlayerId, damage: 25 });
    }
  }


  // Muzzle flash effect
  createMuzzleFlash();

  // Bullet trail effect
  createBulletTrail(origin, direction);

  // Send shoot event to server
  socket.sendJSON({
    type: 'playerShoot',
    origin: { x: origin.x, y: origin.y, z: origin.z },
    direction: { x: direction.x, y: direction.y, z: direction.z },
  });

  // Auto reload when empty
  if (localPlayer.ammo <= 0) {
    setTimeout(reload, 500);
  }
}

function reload() {
  if (localPlayer.isReloading || localPlayer.ammo === localPlayer.maxAmmo) return;
  localPlayer.isReloading = true;
  document.getElementById('ammo-current').textContent = '...';

  setTimeout(() => {
    localPlayer.ammo = localPlayer.maxAmmo;
    localPlayer.isReloading = false;
    updateAmmoDisplay();
  }, 2000);
}

function createMuzzleFlash() {
  const flash = new THREE.PointLight(0xffaa00, 3, 5);
  const pos = new THREE.Vector3();
  camera.getWorldPosition(pos);
  const dir = new THREE.Vector3(0, 0, -1);
  dir.applyQuaternion(camera.getWorldQuaternion(new THREE.Quaternion()));
  flash.position.copy(pos).add(dir.multiplyScalar(1));
  scene.add(flash);
  setTimeout(() => scene.remove(flash), 50);
}


function createBulletTrail(origin, direction) {
  const end = origin.clone().add(direction.clone().multiplyScalar(50));
  const geometry = new THREE.BufferGeometry().setFromPoints([origin, end]);
  const material = new THREE.LineBasicMaterial({ color: 0xffff00, transparent: true, opacity: 0.6 });
  const line = new THREE.Line(geometry, material);
  scene.add(line);
  setTimeout(() => scene.remove(line), 80);
}

function showHitMarker() {
  const marker = document.getElementById('hit-marker');
  marker.classList.add('show');
  setTimeout(() => marker.classList.remove('show'), 200);
}

function showDamageOverlay() {
  const overlay = document.getElementById('damage-overlay');
  overlay.classList.add('hit');
  setTimeout(() => overlay.classList.remove('hit'), 300);
}

// ==========================================
// OTHER PLAYERS
// ==========================================
function createPlayerMesh(id) {
  const group = new THREE.Group();
  group.userData.playerId = id;

  // Body
  const bodyGeo = new THREE.BoxGeometry(0.6, 1.2, 0.4);
  const bodyMat = new THREE.MeshLambertMaterial({ color: 0xe94560 });
  const body = new THREE.Mesh(bodyGeo, bodyMat);
  body.position.y = 0;
  body.castShadow = true;
  body.userData.playerId = id;
  group.add(body);

  // Head
  const headGeo = new THREE.SphereGeometry(0.25, 8, 8);
  const headMat = new THREE.MeshLambertMaterial({ color: 0xffcc99 });
  const head = new THREE.Mesh(headGeo, headMat);
  head.position.y = 0.85;
  head.castShadow = true;
  head.userData.playerId = id;
  group.add(head);


  // Gun
  const gunGeo = new THREE.BoxGeometry(0.1, 0.1, 0.5);
  const gunMat = new THREE.MeshLambertMaterial({ color: 0x333333 });
  const gun = new THREE.Mesh(gunGeo, gunMat);
  gun.position.set(0.4, 0, -0.3);
  gun.userData.playerId = id;
  group.add(gun);

  // Name tag
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 28px Arial';
  ctx.textAlign = 'center';
  ctx.fillText(otherPlayers[id]?.username || 'Player', 128, 40);
  const texture = new THREE.CanvasTexture(canvas);
  const spriteMat = new THREE.SpriteMaterial({ map: texture, transparent: true });
  const sprite = new THREE.Sprite(spriteMat);
  sprite.position.y = 1.4;
  sprite.scale.set(2, 0.5, 1);
  group.add(sprite);

  scene.add(group);
  return group;
}

function removePlayerMesh(id) {
  if (otherPlayers[id] && otherPlayers[id].mesh) {
    scene.remove(otherPlayers[id].mesh);
  }
}


// ==========================================
// NETWORKING (Native WebSocket)
// ==========================================
function connectToServer() {
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  socket = new WebSocket(`${protocol}//${window.location.host}`);

  socket.onopen = () => {
    console.log('WebSocket connected');
  };

  socket.onclose = () => {
    console.log('WebSocket disconnected');
  };

  socket.onmessage = (event) => {
    let data;
    try {
      data = JSON.parse(event.data);
    } catch (e) {
      return;
    }
    handleServerMessage(data);
  };

  // Helper to send messages
  socket.sendJSON = function(data) {
    if (this.readyState === WebSocket.OPEN) {
      this.send(JSON.stringify(data));
    }
  };
}

function handleServerMessage(data) {
  switch (data.type) {
    case 'init':
      myId = data.id;
      console.log('Connected as:', myId);

      // Build map from server data
      buildWalls(data.mapData.walls);
      buildCrates(data.mapData.crates);
      buildPlatforms(data.mapData.platforms);

      // Set initial position
      const me = data.players[myId];
      if (me) {
        yawObject.position.set(me.x, me.y, me.z);
      }

      // Create existing players
      Object.keys(data.players).forEach((id) => {
        if (id !== myId) {
          otherPlayers[id] = {
            ...data.players[id],
            mesh: null,
            targetPos: new THREE.Vector3(data.players[id].x, data.players[id].y, data.players[id].z),
          };
          otherPlayers[id].mesh = createPlayerMesh(id);
          otherPlayers[id].mesh.position.set(data.players[id].x, data.players[id].y - PLAYER_HEIGHT, data.players[id].z);
        }
      });

      updatePlayerCount();
      break;

    case 'playerJoined':
      const player = data.player;
      if (player.id === myId) return;
      otherPlayers[player.id] = {
        ...player,
        mesh: null,
        targetPos: new THREE.Vector3(player.x, player.y, player.z),
      };
      otherPlayers[player.id].mesh = createPlayerMesh(player.id);
      otherPlayers[player.id].mesh.position.set(player.x, player.y - PLAYER_HEIGHT, player.z);
      updatePlayerCount();
      addKillFeedEntry(`${player.username} joined the game`, true);
      break;


    case 'playerMoved':
      if (otherPlayers[data.id]) {
        otherPlayers[data.id].targetPos = new THREE.Vector3(data.x, data.y, data.z);
        otherPlayers[data.id].rotationY = data.rotationY;
      }
      break;

    case 'playerLeft':
      if (otherPlayers[data.id]) {
        removePlayerMesh(data.id);
        const name = otherPlayers[data.id].username || 'Player';
        delete otherPlayers[data.id];
        updatePlayerCount();
        addKillFeedEntry(`${name} left the game`, true);
      }
      break;

    case 'playerShot':
      // Show other player's bullet trail
      const shotOrigin = new THREE.Vector3(data.origin.x, data.origin.y, data.origin.z);
      const shotDirection = new THREE.Vector3(data.direction.x, data.direction.y, data.direction.z);
      createBulletTrail(shotOrigin, shotDirection);
      break;

    case 'damaged':
      localPlayer.health = data.health;
      updateHealthBar();
      showDamageOverlay();
      if (data.health <= 0) {
        die();
      }
      break;

    case 'hitConfirmed':
      showHitMarker();
      break;


    case 'playerKilled':
      addKillFeedEntry(`<span class="killer">${data.killerName}</span> killed <span class="victim">${data.victimName}</span>`);
      // Hide dead player mesh briefly
      if (otherPlayers[data.victimId] && otherPlayers[data.victimId].mesh) {
        otherPlayers[data.victimId].mesh.visible = false;
      }
      break;

    case 'playerRespawned':
      if (otherPlayers[data.id] && otherPlayers[data.id].mesh) {
        otherPlayers[data.id].mesh.visible = true;
      }
      break;

    case 'respawn':
      localPlayer.health = data.health;
      localPlayer.isDead = false;
      localPlayer.ammo = localPlayer.maxAmmo;
      yawObject.position.set(data.x, data.y, data.z);
      localPlayer.velocity.set(0, 0, 0);
      updateHealthBar();
      updateAmmoDisplay();
      document.getElementById('death-screen').style.display = 'none';
      break;

    case 'scoreUpdate':
      updateScoreboard(data.scores);
      break;
  }
}


// ==========================================
// GAME LOGIC
// ==========================================
function die() {
  localPlayer.isDead = true;
  localPlayer.deaths++;
  document.getElementById('death-screen').style.display = 'flex';
  document.exitPointerLock();
}

function updateHealthBar() {
  const bar = document.getElementById('health-bar');
  const text = document.getElementById('health-text');
  bar.style.width = `${localPlayer.health}%`;
  text.textContent = localPlayer.health;

  if (localPlayer.health > 60) {
    bar.style.background = 'linear-gradient(90deg, #4CAF50, #8BC34A)';
  } else if (localPlayer.health > 30) {
    bar.style.background = 'linear-gradient(90deg, #FF9800, #FFC107)';
  } else {
    bar.style.background = 'linear-gradient(90deg, #e94560, #ff6b6b)';
  }
}

function updateAmmoDisplay() {
  document.getElementById('ammo-current').textContent = localPlayer.ammo;
}

function updatePlayerCount() {
  const count = Object.keys(otherPlayers).length + 1;
  document.getElementById('player-count-num').textContent = count;
}


function addKillFeedEntry(text, isSystem = false) {
  const feed = document.getElementById('kill-feed');
  const entry = document.createElement('div');
  entry.className = 'kill-entry';
  entry.innerHTML = text;
  if (isSystem) {
    entry.style.borderLeftColor = '#888';
  }
  feed.prepend(entry);

  // Remove old entries
  while (feed.children.length > 5) {
    feed.removeChild(feed.lastChild);
  }

  // Auto-remove after 5 seconds
  setTimeout(() => {
    if (entry.parentNode) {
      entry.style.opacity = '0';
      setTimeout(() => entry.remove(), 300);
    }
  }, 5000);
}

function updateScoreboard(scores) {
  const tbody = document.getElementById('scoreboard-body');
  tbody.innerHTML = '';

  scores.sort((a, b) => b.kills - a.kills);
  scores.forEach((player) => {
    const row = document.createElement('tr');
    const isMe = player.id === myId;
    row.innerHTML = `
      <td style="color: ${isMe ? '#e94560' : '#fff'}">${player.username}${isMe ? ' (You)' : ''}</td>
      <td style="color: #4CAF50">${player.kills}</td>
      <td style="color: #ff6b6b">${player.deaths}</td>
    `;
    tbody.appendChild(row);
  });
}


// ==========================================
// GAME LOOP
// ==========================================
let lastSendTime = 0;
const SEND_RATE = 50; // Send position every 50ms

function animate() {
  requestAnimationFrame(animate);

  const delta = Math.min(clock.getDelta(), 0.1);

  // Movement
  if (isPointerLocked) {
    updateMovement(delta);

    // Shooting (auto-fire while mouse is held)
    if (mouseDown) {
      shoot();
    }
  }

  // Interpolate other players
  Object.keys(otherPlayers).forEach((id) => {
    const player = otherPlayers[id];
    if (player.mesh && player.targetPos) {
      player.mesh.position.lerp(
        new THREE.Vector3(player.targetPos.x, player.targetPos.y - PLAYER_HEIGHT, player.targetPos.z),
        0.15
      );
      if (player.rotationY !== undefined) {
        player.mesh.rotation.y = player.rotationY;
      }
    }
  });

  // Send position to server
  const now = Date.now();
  if (socket && myId && now - lastSendTime > SEND_RATE) {
    lastSendTime = now;
    socket.sendJSON({
      type: 'playerMove',
      x: yawObject.position.x,
      y: yawObject.position.y,
      z: yawObject.position.z,
      rotationX: pitchObject.rotation.x,
      rotationY: yawObject.rotation.y,
    });
  }

  // Render
  renderer.render(scene, camera);
}


// ==========================================
// UI & START
// ==========================================
function onWindowResize() {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
}

// Start button handler
document.getElementById('play-btn').addEventListener('click', startGame);
document.getElementById('username-input').addEventListener('keydown', (e) => {
  if (e.code === 'Enter') startGame();
});

function startGame() {
  const username = document.getElementById('username-input').value.trim() || 'Player';
  document.getElementById('start-screen').style.display = 'none';
  document.getElementById('hud').style.display = 'block';

  init();

  // Set username after connection
  const waitForConnection = setInterval(() => {
    if (socket && socket.readyState === WebSocket.OPEN) {
      socket.sendJSON({ type: 'setUsername', username: username });
      clearInterval(waitForConnection);
    }
  }, 100);
}
