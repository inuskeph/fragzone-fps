// ==========================================
// FRAGZONE v2.0 - 3D Multiplayer FPS
// Weapons, Power-ups, Better Map, Sounds
// ==========================================

let scene, camera, renderer, clock;
let socket;
let myId = null;
let pitchObject, yawObject;
let isPointerLocked = false;
let keys = {};
let mouseDown = false;
let lastShootTime = 0;
let lastFootstepTime = 0;

const MOVE_SPEED = 12;
const JUMP_FORCE = 8;
const GRAVITY = 20;
const PLAYER_HEIGHT = 1.5;
const PLAYER_RADIUS = 0.4;
const SEND_RATE = 50;
let lastSendTime = 0;

// Weapons data (populated from server)
let WEAPONS = {};
const WEAPON_ORDER = ['pistol', 'smg', 'shotgun', 'sniper', 'rocket'];

let localPlayer = {
  velocity: new THREE.Vector3(),
  canJump: false,
  health: 100,
  shield: 0,
  weapon: 'pistol',
  ammo: 12,
  maxAmmo: 12,
  isReloading: false,
  isDead: false,
  kills: 0,
  deaths: 0,
  inventory: ['pistol'], // weapons collected
  speedMultiplier: 1,
  doubleDamage: false,
};

let otherPlayers = {};
let mapObjects = { walls: [], crates: [], platforms: [], ramps: [] };
let powerupMeshes = {};
let weaponSpawnMeshes = {};
let weaponModel = null;


// ==========================================
// INITIALIZATION
// ==========================================
function init() {
  scene = new THREE.Scene();
  scene.background = new THREE.Color(0x1a1a2e);
  scene.fog = new THREE.FogExp2(0x1a1a2e, 0.015);
  clock = new THREE.Clock();

  camera = new THREE.PerspectiveCamera(80, window.innerWidth / window.innerHeight, 0.1, 1000);
  pitchObject = new THREE.Object3D();
  pitchObject.add(camera);
  yawObject = new THREE.Object3D();
  yawObject.position.set(0, PLAYER_HEIGHT, 0);
  yawObject.add(pitchObject);
  scene.add(yawObject);

  renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.2;
  document.body.insertBefore(renderer.domElement, document.body.firstChild);
  renderer.domElement.id = 'game-canvas';

  // Lighting - moody arena
  const ambientLight = new THREE.AmbientLight(0x4444aa, 0.4);
  scene.add(ambientLight);

  const dirLight = new THREE.DirectionalLight(0xffeedd, 0.6);
  dirLight.position.set(15, 30, 10);
  dirLight.castShadow = true;
  dirLight.shadow.mapSize.set(2048, 2048);
  dirLight.shadow.camera.near = 0.5; dirLight.shadow.camera.far = 80;
  dirLight.shadow.camera.left = -30; dirLight.shadow.camera.right = 30;
  dirLight.shadow.camera.top = 30; dirLight.shadow.camera.bottom = -30;
  scene.add(dirLight);

  // Colored point lights for atmosphere
  const redLight = new THREE.PointLight(0xff4444, 0.8, 20);
  redLight.position.set(-15, 5, -15); scene.add(redLight);
  const blueLight = new THREE.PointLight(0x4444ff, 0.8, 20);
  blueLight.position.set(15, 5, 15); scene.add(blueLight);
  const greenLight = new THREE.PointLight(0x44ff44, 0.5, 15);
  greenLight.position.set(0, 6, 0); scene.add(greenLight);

  buildMap();
  createWeaponModel();
  setupControls();
  connectToServer();
  sounds.init();

  window.addEventListener('resize', onWindowResize);
  animate();
}


// ==========================================
// MAP BUILDING
// ==========================================
function buildMap() {
  // Ground - dark arena floor with grid
  const groundGeo = new THREE.PlaneGeometry(60, 60);
  const groundMat = new THREE.MeshLambertMaterial({ color: 0x2a2a3a });
  const ground = new THREE.Mesh(groundGeo, groundMat);
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  scene.add(ground);

  const gridHelper = new THREE.GridHelper(60, 60, 0x333355, 0x222244);
  gridHelper.position.y = 0.01;
  scene.add(gridHelper);

  // Sky dome
  const skyGeo = new THREE.SphereGeometry(80, 32, 32);
  const skyMat = new THREE.MeshBasicMaterial({ color: 0x0a0a1e, side: THREE.BackSide });
  scene.add(new THREE.Mesh(skyGeo, skyMat));

  // Add some "stars"
  const starGeo = new THREE.BufferGeometry();
  const starVerts = [];
  for (let i = 0; i < 500; i++) {
    const r = 70;
    const theta = Math.random() * Math.PI * 2;
    const phi = Math.random() * Math.PI * 0.5;
    starVerts.push(r * Math.sin(phi) * Math.cos(theta), r * Math.cos(phi), r * Math.sin(phi) * Math.sin(theta));
  }
  starGeo.setAttribute('position', new THREE.Float32BufferAttribute(starVerts, 3));
  const starMat = new THREE.PointsMaterial({ color: 0xffffff, size: 0.3 });
  scene.add(new THREE.Points(starGeo, starMat));
}

function buildWalls(walls) {
  walls.forEach((wall) => {
    const geo = new THREE.BoxGeometry(wall.width, wall.height, wall.depth);
    const mat = new THREE.MeshLambertMaterial({ color: wall.color || 0x666666 });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(wall.x, wall.y, wall.z);
    mesh.castShadow = true; mesh.receiveShadow = true;
    scene.add(mesh);
    // Edge glow
    const edges = new THREE.EdgesGeometry(geo);
    mesh.add(new THREE.LineSegments(edges, new THREE.LineBasicMaterial({ color: 0x4444ff, transparent: true, opacity: 0.3 })));
    mapObjects.walls.push({
      mesh, minX: wall.x - wall.width/2, maxX: wall.x + wall.width/2,
      minY: wall.y - wall.height/2, maxY: wall.y + wall.height/2,
      minZ: wall.z - wall.depth/2, maxZ: wall.z + wall.depth/2,
    });
  });
}


function buildCrates(crates) {
  crates.forEach((crate) => {
    const geo = new THREE.BoxGeometry(crate.size, crate.size, crate.size);
    const mat = new THREE.MeshLambertMaterial({ color: 0x5a3a1a });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(crate.x, crate.y, crate.z);
    mesh.castShadow = true; mesh.receiveShadow = true;
    const edges = new THREE.EdgesGeometry(geo);
    mesh.add(new THREE.LineSegments(edges, new THREE.LineBasicMaterial({ color: 0x3a2010 })));
    scene.add(mesh);
    mapObjects.crates.push({
      mesh, minX: crate.x - crate.size/2, maxX: crate.x + crate.size/2,
      minY: crate.y - crate.size/2, maxY: crate.y + crate.size/2,
      minZ: crate.z - crate.size/2, maxZ: crate.z + crate.size/2,
    });
  });
}

function buildPlatforms(platforms) {
  platforms.forEach((plat) => {
    const geo = new THREE.BoxGeometry(plat.width, plat.height, plat.depth);
    const mat = new THREE.MeshLambertMaterial({ color: plat.color || 0x444466 });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(plat.x, plat.y, plat.z);
    mesh.castShadow = true; mesh.receiveShadow = true;
    const edges = new THREE.EdgesGeometry(geo);
    mesh.add(new THREE.LineSegments(edges, new THREE.LineBasicMaterial({ color: 0x6666aa, transparent: true, opacity: 0.5 })));
    scene.add(mesh);
    mapObjects.platforms.push({
      mesh, minX: plat.x - plat.width/2, maxX: plat.x + plat.width/2,
      minY: plat.y - plat.height/2, maxY: plat.y + plat.height/2,
      minZ: plat.z - plat.depth/2, maxZ: plat.z + plat.depth/2,
    });
  });
}

function buildRamps(ramps) {
  if (!ramps) return;
  ramps.forEach((ramp) => {
    // Create ramp as a rotated box
    const length = ramp.depth;
    const hyp = Math.sqrt(length * length + ramp.height * ramp.height);
    const angle = Math.atan2(ramp.height, length);
    const geo = new THREE.BoxGeometry(ramp.width, 0.2, hyp);
    const mat = new THREE.MeshLambertMaterial({ color: ramp.color || 0x666688 });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(ramp.x, ramp.height / 2, ramp.z);
    if (ramp.direction === 'z+') mesh.rotation.x = -angle;
    else if (ramp.direction === 'z-') mesh.rotation.x = angle;
    mesh.castShadow = true; mesh.receiveShadow = true;
    scene.add(mesh);
    // Simplified collision - treat as a platform at mid height
    mapObjects.ramps.push({
      mesh, x: ramp.x, z: ramp.z, width: ramp.width, depth: ramp.depth,
      height: ramp.height, direction: ramp.direction,
    });
  });
}


function buildPowerups(powerups) {
  powerups.forEach((pu) => { spawnPowerupMesh(pu); });
}

function spawnPowerupMesh(pu) {
  const COLORS = { health: 0x00ff00, shield: 0x00bfff, speed: 0xffff00, damage: 0xff4444, ammo: 0xff8800 };
  const group = new THREE.Group();
  // Floating orb
  const orbGeo = new THREE.SphereGeometry(0.4, 16, 16);
  const orbMat = new THREE.MeshBasicMaterial({ color: COLORS[pu.type] || 0xffffff, transparent: true, opacity: 0.8 });
  const orb = new THREE.Mesh(orbGeo, orbMat);
  group.add(orb);
  // Glow ring
  const ringGeo = new THREE.TorusGeometry(0.6, 0.05, 8, 32);
  const ringMat = new THREE.MeshBasicMaterial({ color: COLORS[pu.type], transparent: true, opacity: 0.5 });
  const ring = new THREE.Mesh(ringGeo, ringMat);
  ring.rotation.x = Math.PI / 2;
  group.add(ring);
  // Point light
  const light = new THREE.PointLight(COLORS[pu.type], 0.5, 5);
  group.add(light);
  group.position.set(pu.x, pu.y, pu.z);
  group.userData = { powerupId: pu.id, type: pu.type };
  scene.add(group);
  powerupMeshes[pu.id] = group;
}

function buildWeaponSpawns(spawns) {
  if (!spawns) return;
  const WEAPON_COLORS = { pistol: 0xaaaaaa, smg: 0x44aaff, shotgun: 0xff8844, sniper: 0x44ff44, rocket: 0xff4444 };
  spawns.forEach((ws, i) => {
    const group = new THREE.Group();
    // Floating weapon pickup
    const geo = new THREE.BoxGeometry(0.3, 0.15, 0.6);
    const mat = new THREE.MeshLambertMaterial({ color: WEAPON_COLORS[ws.weapon] });
    const mesh = new THREE.Mesh(geo, mat);
    group.add(mesh);
    // Label
    const light = new THREE.PointLight(WEAPON_COLORS[ws.weapon], 0.3, 4);
    light.position.y = 0.5;
    group.add(light);
    group.position.set(ws.x, ws.y, ws.z);
    group.userData = { weaponType: ws.weapon, spawnIndex: i };
    scene.add(group);
    weaponSpawnMeshes[i] = group;
  });
}


// ==========================================
// WEAPON MODEL (First Person)
// ==========================================
function createWeaponModel() {
  weaponModel = new THREE.Group();
  updateWeaponModel();
  camera.add(weaponModel);
}

function updateWeaponModel() {
  // Remove old
  while (weaponModel.children.length) weaponModel.remove(weaponModel.children[0]);
  const w = localPlayer.weapon;
  const MODELS = {
    pistol:  { w: 0.06, h: 0.12, d: 0.2, color: 0x555555, x: 0.25, y: -0.2, z: -0.4 },
    smg:     { w: 0.07, h: 0.1, d: 0.4, color: 0x3366aa, x: 0.25, y: -0.2, z: -0.5 },
    shotgun: { w: 0.08, h: 0.08, d: 0.6, color: 0x8b4513, x: 0.25, y: -0.2, z: -0.55 },
    sniper:  { w: 0.05, h: 0.06, d: 0.8, color: 0x2e5a2e, x: 0.2, y: -0.15, z: -0.6 },
    rocket:  { w: 0.1, h: 0.1, d: 0.7, color: 0x664422, x: 0.3, y: -0.25, z: -0.5 },
  };
  const m = MODELS[w] || MODELS.pistol;
  const geo = new THREE.BoxGeometry(m.w, m.h, m.d);
  const mat = new THREE.MeshLambertMaterial({ color: m.color });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(m.x, m.y, m.z);
  weaponModel.add(mesh);
  // Barrel
  const barrelGeo = new THREE.CylinderGeometry(0.015, 0.02, m.d * 0.4, 8);
  const barrelMat = new THREE.MeshLambertMaterial({ color: 0x222222 });
  const barrel = new THREE.Mesh(barrelGeo, barrelMat);
  barrel.rotation.x = Math.PI / 2;
  barrel.position.set(m.x, m.y + m.h * 0.3, m.z - m.d * 0.5);
  weaponModel.add(barrel);
}

// ==========================================
// CONTROLS
// ==========================================
function setupControls() {
  document.addEventListener('click', () => {
    if (!isPointerLocked && !localPlayer.isDead) {
      renderer.domElement.requestPointerLock();
      sounds.resume();
    }
  });
  document.addEventListener('pointerlockchange', () => {
    isPointerLocked = document.pointerLockElement === renderer.domElement;
  });
  document.addEventListener('mousemove', (e) => {
    if (!isPointerLocked) return;
    const sens = 0.002;
    yawObject.rotation.y -= e.movementX * sens;
    pitchObject.rotation.x -= e.movementY * sens;
    pitchObject.rotation.x = Math.max(-Math.PI/2, Math.min(Math.PI/2, pitchObject.rotation.x));
  });
  document.addEventListener('mousedown', (e) => { if (e.button === 0) mouseDown = true; });
  document.addEventListener('mouseup', (e) => { if (e.button === 0) mouseDown = false; });


  document.addEventListener('keydown', (e) => {
    keys[e.code] = true;
    if (e.code === 'Tab') { e.preventDefault(); document.getElementById('scoreboard').style.display = 'block'; }
    if (e.code === 'KeyR' && !localPlayer.isReloading) reload();
    // Weapon switching 1-5
    if (e.code >= 'Digit1' && e.code <= 'Digit5') {
      const idx = parseInt(e.code.replace('Digit', '')) - 1;
      switchWeapon(WEAPON_ORDER[idx]);
    }
    // Q/E for prev/next
    if (e.code === 'KeyQ') switchWeaponRelative(-1);
    if (e.code === 'KeyE') switchWeaponRelative(1);
    // Scroll wheel weapon switch
  });
  document.addEventListener('keyup', (e) => {
    keys[e.code] = false;
    if (e.code === 'Tab') document.getElementById('scoreboard').style.display = 'none';
  });
  document.addEventListener('wheel', (e) => {
    if (isPointerLocked) switchWeaponRelative(e.deltaY > 0 ? 1 : -1);
  });
}

function switchWeapon(weaponId) {
  if (!localPlayer.inventory.includes(weaponId)) return;
  if (localPlayer.weapon === weaponId) return;
  if (localPlayer.isReloading) return;
  localPlayer.weapon = weaponId;
  const wData = WEAPONS[weaponId];
  if (wData) {
    localPlayer.ammo = wData.ammo;
    localPlayer.maxAmmo = wData.maxAmmo;
  }
  updateWeaponModel();
  updateWeaponUI();
  sounds.playSwitch();
  if (socket) socket.sendJSON({ type: 'switchWeapon', weapon: weaponId });
}

function switchWeaponRelative(dir) {
  const current = WEAPON_ORDER.indexOf(localPlayer.weapon);
  const available = WEAPON_ORDER.filter(w => localPlayer.inventory.includes(w));
  const currentInAvailable = available.indexOf(localPlayer.weapon);
  let next = (currentInAvailable + dir + available.length) % available.length;
  switchWeapon(available[next]);
}


// ==========================================
// MOVEMENT & PHYSICS
// ==========================================
function updateMovement(delta) {
  if (localPlayer.isDead) return;
  const speedMult = localPlayer.speedMultiplier || 1;
  const speed = MOVE_SPEED * speedMult * delta;

  const forward = new THREE.Vector3(0, 0, -1);
  forward.applyQuaternion(yawObject.quaternion); forward.y = 0; forward.normalize();
  const right = new THREE.Vector3(1, 0, 0);
  right.applyQuaternion(yawObject.quaternion); right.y = 0; right.normalize();

  const moveDir = new THREE.Vector3(0, 0, 0);
  if (keys['KeyW']) moveDir.add(forward);
  if (keys['KeyS']) moveDir.sub(forward);
  if (keys['KeyD']) moveDir.add(right);
  if (keys['KeyA']) moveDir.sub(right);

  let isMoving = false;
  if (moveDir.length() > 0) {
    moveDir.normalize().multiplyScalar(speed);
    isMoving = true;
  }

  localPlayer.velocity.y -= GRAVITY * delta;
  if (keys['Space'] && localPlayer.canJump) {
    localPlayer.velocity.y = JUMP_FORCE;
    localPlayer.canJump = false;
    sounds.playJump();
  }

  const newPos = yawObject.position.clone();
  newPos.x += moveDir.x;
  newPos.z += moveDir.z;
  newPos.y += localPlayer.velocity.y * delta;

  // Collision
  const colliders = [...mapObjects.walls, ...mapObjects.crates, ...mapObjects.platforms];
  let canMoveX = true, canMoveZ = true;
  for (const obj of colliders) {
    if (newPos.x + PLAYER_RADIUS > obj.minX && newPos.x - PLAYER_RADIUS < obj.maxX &&
        yawObject.position.z + PLAYER_RADIUS > obj.minZ && yawObject.position.z - PLAYER_RADIUS < obj.maxZ &&
        newPos.y > obj.minY && newPos.y - PLAYER_HEIGHT < obj.maxY) canMoveX = false;
    if (yawObject.position.x + PLAYER_RADIUS > obj.minX && yawObject.position.x - PLAYER_RADIUS < obj.maxX &&
        newPos.z + PLAYER_RADIUS > obj.minZ && newPos.z - PLAYER_RADIUS < obj.maxZ &&
        newPos.y > obj.minY && newPos.y - PLAYER_HEIGHT < obj.maxY) canMoveZ = false;
  }
  if (canMoveX) yawObject.position.x = newPos.x;
  if (canMoveZ) yawObject.position.z = newPos.z;
  yawObject.position.y = newPos.y;

  // Platform landing
  for (const obj of [...mapObjects.platforms, ...mapObjects.crates]) {
    if (yawObject.position.x + PLAYER_RADIUS > obj.minX && yawObject.position.x - PLAYER_RADIUS < obj.maxX &&
        yawObject.position.z + PLAYER_RADIUS > obj.minZ && yawObject.position.z - PLAYER_RADIUS < obj.maxZ) {
      if (yawObject.position.y - PLAYER_HEIGHT <= obj.maxY && yawObject.position.y - PLAYER_HEIGHT >= obj.maxY - 0.5 && localPlayer.velocity.y <= 0) {
        yawObject.position.y = obj.maxY + PLAYER_HEIGHT;
        localPlayer.velocity.y = 0;
        localPlayer.canJump = true;
      }
    }
  }

  // Floor
  if (yawObject.position.y < PLAYER_HEIGHT) {
    yawObject.position.y = PLAYER_HEIGHT; localPlayer.velocity.y = 0; localPlayer.canJump = true;
  }
  // Bounds (larger map now)
  yawObject.position.x = Math.max(-24, Math.min(24, yawObject.position.x));
  yawObject.position.z = Math.max(-24, Math.min(24, yawObject.position.z));

  // Footstep sounds
  if (isMoving && localPlayer.canJump) {
    const now = Date.now();
    const stepInterval = speedMult > 1 ? 250 : 400;
    if (now - lastFootstepTime > stepInterval) {
      sounds.playFootstep(); lastFootstepTime = now;
    }
  }
}


// ==========================================
// SHOOTING
// ==========================================
function shoot() {
  if (localPlayer.isDead || localPlayer.isReloading) return;
  if (localPlayer.ammo <= 0) { reload(); return; }

  const wData = WEAPONS[localPlayer.weapon];
  // Fallback weapon data if WEAPONS not loaded yet
  const fireRate = wData ? wData.fireRate : 400;
  const spread = wData ? wData.spread : 0.01;
  const pellets = wData ? (wData.pellets || 1) : 1;
  const weaponDamage = wData ? wData.damage : 20;

  const now = Date.now();
  if (now - lastShootTime < fireRate) return;
  lastShootTime = now;

  localPlayer.ammo--;
  updateAmmoDisplay();
  sounds.playWeaponSound(localPlayer.weapon);

  const direction = new THREE.Vector3(0, 0, -1);
  direction.applyQuaternion(camera.getWorldQuaternion(new THREE.Quaternion()));
  const origin = new THREE.Vector3();
  camera.getWorldPosition(origin);

  // Apply spread and detect hits
  for (let p = 0; p < pellets; p++) {
    const dir = direction.clone();
    dir.x += (Math.random() - 0.5) * spread;
    dir.y += (Math.random() - 0.5) * spread;
    dir.z += (Math.random() - 0.5) * spread;
    dir.normalize();

    // Raycast against other player meshes
    const raycaster = new THREE.Raycaster(origin.clone(), dir, 0, 150);
    const playerMeshes = [];
    Object.keys(otherPlayers).forEach((id) => {
      if (otherPlayers[id].mesh && otherPlayers[id].mesh.visible) {
        playerMeshes.push(otherPlayers[id].mesh);
      }
    });

    const intersects = raycaster.intersectObjects(playerMeshes, true);
    if (intersects.length > 0) {
      // Find which player was hit by traversing up to find playerId
      let hitPlayerId = null;
      for (let i = 0; i < intersects.length; i++) {
        let obj = intersects[i].object;
        // Walk up the parent chain to find the group with playerId
        while (obj) {
          if (obj.userData && obj.userData.playerId) {
            hitPlayerId = obj.userData.playerId;
            break;
          }
          obj = obj.parent;
        }
        if (hitPlayerId) break;
      }

      if (hitPlayerId) {
        let dmg = weaponDamage;
        if (localPlayer.doubleDamage) dmg *= 2;
        socket.sendJSON({ type: 'playerHit', targetId: hitPlayerId, damage: dmg, weapon: localPlayer.weapon });
      }
    }
    createBulletTrail(origin.clone(), dir);
  }

  createMuzzleFlash();
  // Weapon recoil animation
  if (weaponModel) {
    weaponModel.position.z = 0.05;
    setTimeout(() => { if (weaponModel) weaponModel.position.z = 0; }, 50);
  }

  socket.sendJSON({ type: 'playerShoot', origin: {x:origin.x,y:origin.y,z:origin.z}, direction: {x:direction.x,y:direction.y,z:direction.z}, weapon: localPlayer.weapon });
  if (localPlayer.ammo <= 0) setTimeout(reload, 500);
}

function reload() {
  if (localPlayer.isReloading) return;
  const wData = WEAPONS[localPlayer.weapon];
  const maxAmmo = wData ? wData.maxAmmo : 12;
  const reloadTime = wData ? wData.reloadTime : 1500;
  if (localPlayer.ammo === maxAmmo) return;
  localPlayer.isReloading = true;
  document.getElementById('ammo-current').textContent = '...';
  sounds.playReload();
  setTimeout(() => {
    localPlayer.ammo = maxAmmo;
    localPlayer.maxAmmo = maxAmmo;
    localPlayer.isReloading = false;
    updateAmmoDisplay();
  }, reloadTime);
}


function createMuzzleFlash() {
  const flash = new THREE.PointLight(0xffaa00, 5, 8);
  const pos = new THREE.Vector3(); camera.getWorldPosition(pos);
  const dir = new THREE.Vector3(0, 0, -1);
  dir.applyQuaternion(camera.getWorldQuaternion(new THREE.Quaternion()));
  flash.position.copy(pos).add(dir.multiplyScalar(1));
  scene.add(flash);
  setTimeout(() => scene.remove(flash), 80);
}

function createBulletTrail(origin, direction) {
  const end = origin.clone().add(direction.clone().multiplyScalar(60));
  const geo = new THREE.BufferGeometry().setFromPoints([origin.clone(), end]);
  const mat = new THREE.LineBasicMaterial({ color: 0xffff44, transparent: true, opacity: 0.8 });
  const line = new THREE.Line(geo, mat);
  scene.add(line);
  setTimeout(() => scene.remove(line), 150);
}

function showHitMarker() {
  const m = document.getElementById('hit-marker');
  m.classList.add('show'); setTimeout(() => m.classList.remove('show'), 200);
}
function showDamageOverlay() {
  const o = document.getElementById('damage-overlay');
  o.classList.add('hit'); setTimeout(() => o.classList.remove('hit'), 300);
}

// ==========================================
// OTHER PLAYERS
// ==========================================
function createPlayerMesh(id) {
  const group = new THREE.Group();
  group.userData.playerId = id;
  // Body - make hitbox bigger for easier hits
  const bodyGeo = new THREE.BoxGeometry(0.8, 1.4, 0.6);
  const bodyMat = new THREE.MeshLambertMaterial({ color: 0xe94560 });
  const body = new THREE.Mesh(bodyGeo, bodyMat);
  body.castShadow = true; body.userData.playerId = id;
  group.add(body);
  // Head
  const headGeo = new THREE.SphereGeometry(0.3, 8, 8);
  const headMat = new THREE.MeshLambertMaterial({ color: 0xffcc99 });
  const head = new THREE.Mesh(headGeo, headMat);
  head.position.y = 0.95; head.castShadow = true; head.userData.playerId = id;
  group.add(head);
  // Gun
  const gunGeo = new THREE.BoxGeometry(0.08, 0.08, 0.45);
  const gunMat = new THREE.MeshLambertMaterial({ color: 0x333333 });
  const gun = new THREE.Mesh(gunGeo, gunMat);
  gun.position.set(0.4, 0, -0.3); gun.userData.playerId = id;
  group.add(gun);
  // Name tag
  const canvas = document.createElement('canvas');
  canvas.width = 256; canvas.height = 64;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#ffffff'; ctx.font = 'bold 24px Arial'; ctx.textAlign = 'center';
  ctx.fillText(otherPlayers[id]?.username || 'Player', 128, 40);
  const tex = new THREE.CanvasTexture(canvas);
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true }));
  sprite.position.y = 1.6; sprite.scale.set(2, 0.5, 1);
  sprite.userData.playerId = id; // Important: set playerId on sprite too
  group.add(sprite);
  scene.add(group);
  return group;
}

function removePlayerMesh(id) {
  if (otherPlayers[id]?.mesh) scene.remove(otherPlayers[id].mesh);
}


// ==========================================
// NETWORKING
// ==========================================
function connectToServer() {
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  socket = new WebSocket(`${protocol}//${window.location.host}`);
  socket.onopen = () => console.log('Connected');
  socket.onclose = () => console.log('Disconnected');
  socket.onmessage = (event) => { try { handleServerMessage(JSON.parse(event.data)); } catch(e) {} };
  socket.sendJSON = function(data) { if (this.readyState === WebSocket.OPEN) this.send(JSON.stringify(data)); };
}

function handleServerMessage(data) {
  switch (data.type) {
    case 'init':
      myId = data.id;
      WEAPONS = data.weapons;
      localPlayer.ammo = WEAPONS.pistol.ammo;
      localPlayer.maxAmmo = WEAPONS.pistol.maxAmmo;
      buildWalls(data.mapData.walls);
      buildCrates(data.mapData.crates);
      buildPlatforms(data.mapData.platforms);
      buildRamps(data.mapData.ramps);
      buildWeaponSpawns(data.mapData.weaponSpawns);
      buildPowerups(data.powerups);
      const me = data.players[myId];
      if (me) yawObject.position.set(me.x, me.y, me.z);
      Object.keys(data.players).forEach((id) => {
        if (id !== myId) {
          otherPlayers[id] = { ...data.players[id], mesh: null, targetPos: new THREE.Vector3(data.players[id].x, data.players[id].y, data.players[id].z) };
          otherPlayers[id].mesh = createPlayerMesh(id);
          otherPlayers[id].mesh.position.set(data.players[id].x, data.players[id].y - 0.7, data.players[id].z);
        }
      });
      updatePlayerCount(); updateWeaponUI();
      break;

    case 'playerJoined':
      const p = data.player;
      if (p.id === myId) return;
      otherPlayers[p.id] = { ...p, mesh: null, targetPos: new THREE.Vector3(p.x, p.y, p.z) };
      otherPlayers[p.id].mesh = createPlayerMesh(p.id);
      otherPlayers[p.id].mesh.position.set(p.x, p.y - 0.7, p.z);
      updatePlayerCount();
      addKillFeedEntry(`${p.username} joined`, true);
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
        addKillFeedEntry(`${otherPlayers[data.id].username} left`, true);
        delete otherPlayers[data.id];
        updatePlayerCount();
      }
      break;


    case 'playerShot':
      const o = new THREE.Vector3(data.origin.x, data.origin.y, data.origin.z);
      const d = new THREE.Vector3(data.direction.x, data.direction.y, data.direction.z);
      createBulletTrail(o, d);
      break;

    case 'damaged':
      localPlayer.health = data.health;
      localPlayer.shield = data.shield || 0;
      updateHealthBar(); updateShieldBar();
      showDamageOverlay(); sounds.playDamage();
      if (data.health <= 0) die();
      break;

    case 'hitConfirmed':
      showHitMarker(); sounds.playHit();
      break;

    case 'playerKilled':
      const weaponName = data.weapon ? (WEAPONS[data.weapon]?.name || data.weapon) : '';
      addKillFeedEntry(`<span class="killer">${data.killerName}</span> <span class="weapon-icon">[${weaponName}]</span> <span class="victim">${data.victimName}</span>`);
      if (data.killerId === myId) sounds.playKill();
      if (otherPlayers[data.victimId]?.mesh) otherPlayers[data.victimId].mesh.visible = false;
      break;

    case 'playerRespawned':
      if (otherPlayers[data.id]?.mesh) otherPlayers[data.id].mesh.visible = true;
      break;

    case 'respawn':
      localPlayer.health = data.health; localPlayer.shield = 0;
      localPlayer.isDead = false;
      localPlayer.weapon = 'pistol'; localPlayer.inventory = ['pistol'];
      localPlayer.ammo = WEAPONS.pistol.ammo; localPlayer.maxAmmo = WEAPONS.pistol.maxAmmo;
      localPlayer.speedMultiplier = 1; localPlayer.doubleDamage = false;
      yawObject.position.set(data.x, data.y, data.z);
      localPlayer.velocity.set(0, 0, 0);
      updateHealthBar(); updateShieldBar(); updateAmmoDisplay(); updateWeaponModel(); updateWeaponUI();
      document.getElementById('death-screen').style.display = 'none';
      document.getElementById('powerup-indicators').innerHTML = '';
      break;

    case 'scoreUpdate':
      updateScoreboard(data.scores);
      break;


    case 'powerupCollected':
      if (powerupMeshes[data.powerupId]) {
        scene.remove(powerupMeshes[data.powerupId]);
        delete powerupMeshes[data.powerupId];
      }
      break;

    case 'powerupSpawned':
      spawnPowerupMesh(data.powerup);
      break;

    case 'powerupApplied':
      sounds.playPickup();
      showPickupNotification(data.effect, data.value, data.duration);
      if (data.effect === 'health') { localPlayer.health = data.health; updateHealthBar(); }
      if (data.effect === 'shield') { localPlayer.shield = data.shield; updateShieldBar(); }
      if (data.effect === 'speed') {
        localPlayer.speedMultiplier = 1.8;
        addPowerupIndicator('speed', 'SPEED BOOST', data.duration);
      }
      if (data.effect === 'damage') {
        localPlayer.doubleDamage = true;
        addPowerupIndicator('damage', '2X DAMAGE', data.duration);
      }
      if (data.effect === 'ammo') {
        localPlayer.ammo = localPlayer.maxAmmo; updateAmmoDisplay();
      }
      break;

    case 'powerupExpired':
      if (data.effect === 'speed') localPlayer.speedMultiplier = 1;
      if (data.effect === 'damage') localPlayer.doubleDamage = false;
      removePowerupIndicator(data.effect);
      break;

    case 'weaponPickedUp':
      if (!localPlayer.inventory.includes(data.weapon)) localPlayer.inventory.push(data.weapon);
      switchWeapon(data.weapon);
      sounds.playPickup();
      showPickupNotification('weapon', 0, 0, WEAPONS[data.weapon]?.name || data.weapon);
      break;

    case 'playerSwitchedWeapon':
      // Could update other player's weapon model here
      break;
  }
}


// ==========================================
// GAME LOGIC & UI
// ==========================================
function die() {
  localPlayer.isDead = true; localPlayer.deaths++;
  document.getElementById('death-screen').style.display = 'flex';
  document.exitPointerLock();
}

function updateHealthBar() {
  const bar = document.getElementById('health-bar');
  const text = document.getElementById('health-text');
  bar.style.width = `${localPlayer.health}%`;
  text.textContent = Math.max(0, localPlayer.health);
  if (localPlayer.health > 60) bar.style.background = 'linear-gradient(90deg, #4CAF50, #8BC34A)';
  else if (localPlayer.health > 30) bar.style.background = 'linear-gradient(90deg, #FF9800, #FFC107)';
  else bar.style.background = 'linear-gradient(90deg, #e94560, #ff6b6b)';
}

function updateShieldBar() {
  document.getElementById('shield-bar').style.width = `${localPlayer.shield}%`;
  document.getElementById('shield-text').textContent = localPlayer.shield;
}

function updateAmmoDisplay() {
  document.getElementById('ammo-current').textContent = localPlayer.ammo;
  document.getElementById('ammo-max').textContent = localPlayer.maxAmmo;
}

function updateWeaponUI() {
  const wData = WEAPONS[localPlayer.weapon];
  document.getElementById('weapon-name').textContent = wData ? wData.name : localPlayer.weapon;
  updateAmmoDisplay();
  // Update weapon slots
  document.querySelectorAll('.weapon-slot').forEach((slot) => {
    const w = slot.dataset.weapon;
    slot.classList.toggle('active', w === localPlayer.weapon);
    slot.classList.toggle('locked', !localPlayer.inventory.includes(w));
  });
}

function updatePlayerCount() {
  document.getElementById('player-count-num').textContent = Object.keys(otherPlayers).length + 1;
}

function addKillFeedEntry(text, isSystem = false) {
  const feed = document.getElementById('kill-feed');
  const entry = document.createElement('div');
  entry.className = 'kill-entry'; entry.innerHTML = text;
  if (isSystem) entry.style.borderLeftColor = '#888';
  feed.prepend(entry);
  while (feed.children.length > 6) feed.removeChild(feed.lastChild);
  setTimeout(() => { if (entry.parentNode) { entry.style.opacity = '0'; setTimeout(() => entry.remove(), 300); } }, 5000);
}


function updateScoreboard(scores) {
  const tbody = document.getElementById('scoreboard-body');
  tbody.innerHTML = '';
  scores.sort((a, b) => b.kills - a.kills);
  scores.forEach((p) => {
    const row = document.createElement('tr');
    const isMe = p.id === myId;
    const kd = p.deaths > 0 ? (p.kills / p.deaths).toFixed(1) : p.kills.toFixed(1);
    row.innerHTML = `<td style="color:${isMe?'#e94560':'#fff'}">${p.username}${isMe?' (You)':''}</td><td style="color:#4CAF50">${p.kills}</td><td style="color:#ff6b6b">${p.deaths}</td><td>${kd}</td>`;
    tbody.appendChild(row);
  });
}

function showPickupNotification(effect, value, duration, weaponName) {
  const el = document.getElementById('pickup-notification');
  const MSGS = {
    health: `+${value} HEALTH`, shield: `+${value} SHIELD`,
    speed: `SPEED BOOST (${(duration/1000).toFixed(0)}s)`,
    damage: `DOUBLE DAMAGE (${(duration/1000).toFixed(0)}s)`,
    ammo: 'AMMO REFILLED', weapon: `PICKED UP: ${weaponName}`,
  };
  el.textContent = MSGS[effect] || 'PICKUP';
  el.style.color = { health:'#00ff00', shield:'#00bfff', speed:'#ffff00', damage:'#ff4444', ammo:'#ff8800', weapon:'#ffffff' }[effect] || '#fff';
  el.classList.add('show');
  setTimeout(() => el.classList.remove('show'), 2000);
}

function addPowerupIndicator(type, label, duration) {
  const el = document.getElementById('powerup-indicators');
  const div = document.createElement('div');
  div.className = `powerup-active ${type}`; div.id = `pu-indicator-${type}`;
  div.textContent = label;
  el.appendChild(div);
  if (duration) setTimeout(() => removePowerupIndicator(type), duration);
}

function removePowerupIndicator(type) {
  const el = document.getElementById(`pu-indicator-${type}`);
  if (el) el.remove();
}


// ==========================================
// MINIMAP
// ==========================================
function updateMinimap() {
  const canvas = document.getElementById('minimap-canvas');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  const W = canvas.width, H = canvas.height;
  const scale = W / 55; // Map is ~50 units

  ctx.fillStyle = 'rgba(0,0,0,0.8)'; ctx.fillRect(0, 0, W, H);

  // Draw walls
  ctx.fillStyle = 'rgba(100,100,150,0.6)';
  mapObjects.walls.forEach(w => {
    const x = (w.mesh.position.x + 25) * scale;
    const z = (w.mesh.position.z + 25) * scale;
    const ww = (w.maxX - w.minX) * scale;
    const wd = (w.maxZ - w.minZ) * scale;
    ctx.fillRect(x - ww/2, z - wd/2, ww, wd);
  });

  // Draw other players (red dots)
  ctx.fillStyle = '#ff4444';
  Object.values(otherPlayers).forEach(p => {
    if (p.mesh && p.mesh.visible) {
      const x = (p.targetPos.x + 25) * scale;
      const z = (p.targetPos.z + 25) * scale;
      ctx.beginPath(); ctx.arc(x, z, 3, 0, Math.PI*2); ctx.fill();
    }
  });

  // Draw powerups (colored dots)
  Object.values(powerupMeshes).forEach(pm => {
    const colors = { health:'#00ff00', shield:'#00bfff', speed:'#ffff00', damage:'#ff4444', ammo:'#ff8800' };
    ctx.fillStyle = colors[pm.userData.type] || '#fff';
    const x = (pm.position.x + 25) * scale;
    const z = (pm.position.z + 25) * scale;
    ctx.beginPath(); ctx.arc(x, z, 2, 0, Math.PI*2); ctx.fill();
  });

  // Draw self (green triangle)
  if (yawObject) {
    const px = (yawObject.position.x + 25) * scale;
    const pz = (yawObject.position.z + 25) * scale;
    ctx.save(); ctx.translate(px, pz); ctx.rotate(-yawObject.rotation.y);
    ctx.fillStyle = '#00ff00';
    ctx.beginPath(); ctx.moveTo(0, -5); ctx.lineTo(-3, 4); ctx.lineTo(3, 4); ctx.closePath(); ctx.fill();
    ctx.restore();
  }
}


// ==========================================
// PICKUP DETECTION
// ==========================================
function checkPickups() {
  if (localPlayer.isDead) return;
  const pos = yawObject.position;

  // Check powerups
  Object.keys(powerupMeshes).forEach((id) => {
    const mesh = powerupMeshes[id];
    const dist = pos.distanceTo(mesh.position);
    if (dist < 1.5) {
      socket.sendJSON({ type: 'pickupPowerup', powerupId: id });
    }
  });

  // Check weapon spawns
  Object.keys(weaponSpawnMeshes).forEach((idx) => {
    const mesh = weaponSpawnMeshes[idx];
    const dist = pos.distanceTo(mesh.position);
    if (dist < 2 && !localPlayer.inventory.includes(mesh.userData.weaponType)) {
      socket.sendJSON({ type: 'pickupWeapon', weapon: mesh.userData.weaponType });
    }
  });
}

// ==========================================
// GAME LOOP
// ==========================================
let animFrame = 0;
function animate() {
  requestAnimationFrame(animate);
  const delta = Math.min(clock.getDelta(), 0.1);
  animFrame++;

  if (isPointerLocked) {
    updateMovement(delta);
    if (mouseDown) shoot();
    checkPickups();
  }

  // Interpolate other players
  Object.values(otherPlayers).forEach((player) => {
    if (player.mesh && player.targetPos) {
      // Position mesh so body center is at player eye height - 0.5
      // targetPos.y is the player's eye/camera height (1.5 from ground)
      // We want mesh center at (targetPos.y - 0.7) so body spans from feet to neck
      const targetMeshPos = new THREE.Vector3(
        player.targetPos.x,
        player.targetPos.y - 0.7,
        player.targetPos.z
      );
      player.mesh.position.lerp(targetMeshPos, 0.25);
      if (player.rotationY !== undefined) player.mesh.rotation.y = player.rotationY;
    }
  });

  // Animate powerups (float & rotate)
  Object.values(powerupMeshes).forEach((mesh) => {
    mesh.rotation.y += delta * 2;
    mesh.position.y = mesh.userData.baseY || mesh.position.y;
    mesh.position.y += Math.sin(Date.now() * 0.003 + mesh.position.x) * 0.2;
    if (!mesh.userData.baseY) mesh.userData.baseY = mesh.position.y;
  });

  // Animate weapon spawns
  Object.values(weaponSpawnMeshes).forEach((mesh) => {
    mesh.rotation.y += delta * 1.5;
    mesh.position.y += Math.sin(Date.now() * 0.002 + mesh.position.z) * 0.003;
  });

  // Send position
  const now = Date.now();
  if (socket && myId && now - lastSendTime > SEND_RATE) {
    lastSendTime = now;
    socket.sendJSON({ type: 'playerMove', x: yawObject.position.x, y: yawObject.position.y, z: yawObject.position.z, rotationX: pitchObject.rotation.x, rotationY: yawObject.rotation.y });
  }

  // Update minimap every 5 frames
  if (animFrame % 5 === 0) updateMinimap();

  renderer.render(scene, camera);
}


// ==========================================
// START & RESIZE
// ==========================================
function onWindowResize() {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
}

document.getElementById('play-btn').addEventListener('click', startGame);
document.getElementById('username-input').addEventListener('keydown', (e) => { if (e.code === 'Enter') startGame(); });

function startGame() {
  const username = document.getElementById('username-input').value.trim() || 'Player';
  document.getElementById('start-screen').style.display = 'none';
  document.getElementById('hud').style.display = 'block';
  init();
  const waitForConnection = setInterval(() => {
    if (socket && socket.readyState === WebSocket.OPEN) {
      socket.sendJSON({ type: 'setUsername', username });
      clearInterval(waitForConnection);
    }
  }, 100);
}
