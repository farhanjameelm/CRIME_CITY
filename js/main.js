import * as THREE from 'three';
import { Input } from './input.js';
import { buildCity } from './city.js';
import { Player } from './player.js';
import { Vehicle, spawnTraffic } from './vehicles.js';
import { spawnPeds, Pedestrian } from './peds.js';
import { PoliceSystem } from './police.js';
import { HUD } from './hud.js';
import { MissionSystem } from './missions.js';
import { WEAPONS, createPickupMesh, hitscan } from './weapons.js';
import { rand, clamp, dist2d } from './utils.js';

// ---------- Renderer / Scene ----------
const canvas = document.getElementById('game-canvas');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x87ceeb);
scene.fog = new THREE.Fog(0x87ceeb, 80, 500);

const camera = new THREE.PerspectiveCamera(70, window.innerWidth / window.innerHeight, 0.1, 1000);
camera.position.set(0, 5, -10);

Input.init(canvas);

// ---------- Lights ----------
const sun = new THREE.DirectionalLight(0xffffff, 1.2);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.camera.left = -80; sun.shadow.camera.right = 80;
sun.shadow.camera.top = 80; sun.shadow.camera.bottom = -80;
sun.shadow.camera.far = 400;
scene.add(sun);
scene.add(sun.target);

const ambient = new THREE.AmbientLight(0xffffff, 0.5);
scene.add(ambient);
const hemi = new THREE.HemisphereLight(0xbfd9ff, 0x3a4a3a, 0.4);
scene.add(hemi);

// ---------- World ----------
const city = buildCity(scene);
const hud = new HUD();
const player = new Player(scene, city);
const traffic = spawnTraffic(scene, city, 24);
const peds = spawnPeds(scene, city, 45);
const police = new PoliceSystem(scene, city, player, peds);
const missions = new MissionSystem(scene, city, player, hud, (amt) => {
  money += amt;
  hud.setMoney(money);
});

// parked vehicles (enterable)
const parked = [];
for (let i = 0; i < 14; i++) {
  const n = city.nodes[Math.floor(rand(0, city.nodes.length))];
  const v = new Vehicle(scene, city, {
    x: n.x + rand(-5, 5), z: n.z + rand(-5, 5),
    heading: rand(0, Math.PI * 2), color: undefined, isTraffic: false,
  });
  v.maxSpeed = rand(16, 24);
  parked.push(v);
}
const allVehicles = [...traffic, ...parked];

// ---------- Weapon pickups ----------
const weaponPickups = [];
const pickupTypes = ['pistol', 'shotgun', 'rifle'];
for (let i = 0; i < 18; i++) {
  const n = city.nodes[Math.floor(rand(0, city.nodes.length))];
  const type = pickupTypes[i % 3];
  const mesh = createPickupMesh(type);
  mesh.position.set(n.x + rand(-4, 4), 0, n.z + rand(-4, 4));
  scene.add(mesh);
  weaponPickups.push({ mesh, type, baseY: 0 });
}

// ---------- Tracers & muzzle flash ----------
const tracers = [];
const flashLight = new THREE.PointLight(0xffcc66, 0, 15);
scene.add(flashLight);
let flashLife = 0;

function spawnTracer(from, to, color = 0xffe08a) {
  const geo = new THREE.BufferGeometry().setFromPoints([from.clone(), to.clone()]);
  const line = new THREE.Line(geo, new THREE.LineBasicMaterial({
    color, transparent: true, opacity: 0.9,
  }));
  scene.add(line);
  tracers.push({ line, life: 0.09 });
}

function updateTracers(dt) {
  for (let i = tracers.length - 1; i >= 0; i--) {
    const t = tracers[i];
    t.life -= dt;
    t.line.material.opacity = Math.max(0, t.life / 0.09);
    if (t.life <= 0) {
      scene.remove(t.line);
      t.line.geometry.dispose();
      t.line.material.dispose();
      tracers.splice(i, 1);
    }
  }
  if (flashLife > 0) {
    flashLife -= dt;
    flashLight.intensity = Math.max(0, flashLife * 30);
  }
}

// ---------- Rain (simple particle system) ----------
const RAIN_COUNT = 1200;
const rainGeo = new THREE.BufferGeometry();
const rainPos = new Float32Array(RAIN_COUNT * 3);
for (let i = 0; i < RAIN_COUNT; i++) {
  rainPos[i * 3] = rand(-40, 40);
  rainPos[i * 3 + 1] = rand(0, 40);
  rainPos[i * 3 + 2] = rand(-40, 40);
}
rainGeo.setAttribute('position', new THREE.BufferAttribute(rainPos, 3));
const rain = new THREE.Points(rainGeo, new THREE.PointsMaterial({
  color: 0x9ab8d8, size: 0.12, transparent: true, opacity: 0.6,
}));
rain.visible = false;
scene.add(rain);
let raining = false, rainTarget = 0;

// ---------- Game state ----------
let gameMinutes = 12 * 60; // start noon
const DAY_LENGTH = 480;    // real seconds per game day
let paused = false, mapOpen = false, dead = false;
let money = 500;
let enterCooldown = 0;
let playerShotTimer = 0;   // >0 means player recently fired (NPCs get hostile)
let prevMouseDown = false;

// ---------- UI wiring ----------
document.getElementById('start-btn').addEventListener('click', () => {
  document.getElementById('start-screen').classList.add('hidden');
  document.getElementById('hud').classList.remove('hidden');
  player.giveWeapon('pistol'); // starting sidearm
  missions.startFirst();
  canvas.requestPointerLock();
});
document.getElementById('resume-btn').addEventListener('click', () => {
  document.getElementById('pause-menu').classList.add('hidden');
  paused = false;
  canvas.requestPointerLock();
});
document.getElementById('restart-btn').addEventListener('click', () => location.reload());
document.getElementById('respawn-btn').addEventListener('click', () => {
  document.getElementById('death-screen').classList.add('hidden');
  dead = false;
  police.clear();
  player.respawn(city.roadPos(4), city.roadPos(4));
  hud.setMoney(money);
  canvas.requestPointerLock();
});

document.getElementById('map-btn').addEventListener('click', () => {
  mapOpen = !mapOpen;
  hud.toggleBigMap(mapOpen);
  if (mapOpen) hud.drawBigMap(player, city);
});
window.addEventListener('keydown', (e) => {
  if (e.code === 'KeyM' || e.code === 'Tab') {
    if (e.code === 'Tab') e.preventDefault();
    mapOpen = !mapOpen;
    hud.toggleBigMap(mapOpen);
    if (mapOpen) hud.drawBigMap(player, city);
  }
  if (e.code === 'Escape' && !dead) {
    // pointer lock exit triggers pause via lock change; handle manually too
  }
});
document.addEventListener('pointerlockchange', () => {
  const startHidden = document.getElementById('start-screen').classList.contains('hidden');
  const hudVisible = !document.getElementById('hud').classList.contains('hidden');
  const gameStarted = startHidden && hudVisible;
  if (!Input.locked && gameStarted && !dead && !mapOpen && !paused) {
    paused = true;
    document.getElementById('pause-menu').classList.remove('hidden');
  }
});

// ---------- Combat: punch ----------
player.onPunch = () => {
  const px = player.pos.x, pz = player.pos.z;
  const fx = Math.sin(player.heading), fz = Math.cos(player.heading);
  let hitSomething = false;

  // hit peds
  for (const ped of peds) {
    if (ped.dead) continue;
    const dx = ped.pos.x - px, dz = ped.pos.z - pz;
    const d = Math.hypot(dx, dz);
    if (d < 2.2) {
      const dot = (dx * fx + dz * fz) / (d || 1);
      if (dot > 0.3) {
        ped._lastHitPos = player.pos;
        if (ped.hit(25)) {
          money += 50; // street cred
          hud.setMoney(money);
        }
        police.addCrime(0.8);
        hitSomething = true;
      }
    }
  }

  // hit vehicles (damage them)
  for (const v of allVehicles) {
    const dx = v.pos.x - px, dz = v.pos.z - pz;
    const d = Math.hypot(dx, dz);
    if (d < 2.8) {
      const dot = (dx * fx + dz * fz) / (d || 1);
      if (dot > 0.2) {
        v.damage(6);
        police.addCrime(0.5);
        hitSomething = true;
      }
    }
  }

  // hit police = bigger crime
  for (const cop of police.cops) {
    const dx = cop.pos.x - px, dz = cop.pos.z - pz;
    if (Math.hypot(dx, dz) < 2.8) police.addCrime(1.5);
  }
};

// ---------- Vehicle enter/exit ----------
function tryEnterExit() {
  if (player.inVehicle) {
    // exit
    const v = player.inVehicle;
    const side = new THREE.Vector3(Math.cos(v.heading), 0, -Math.sin(v.heading));
    player.pos.set(v.pos.x + side.x * 2.2, 0, v.pos.z + side.z * 2.2);
    player.inVehicle = null;
    v.driver = null;
    v.isTraffic = true; // rejoin traffic behavior if it was a traffic car
    v.initTraffic?.();
    player.mesh.visible = true;
    hud.setSpeed(0, false);
    return;
  }
  // find nearest vehicle within 3.5m
  let best = null, bd = 3.5;
  for (const v of allVehicles) {
    if (v.isPolice && police.cops.includes(v)) continue; // can't steal cop cars mid-chase
    const d = dist2d(player.pos.x, player.pos.z, v.pos.x, v.pos.z);
    if (d < bd) { bd = d; best = v; }
  }
  if (best) {
    player.inVehicle = best;
    best.driver = 'player';
    player.mesh.visible = false;
    police.addCrime(0.6); // grand theft auto
    // if it was traffic, remove from traffic list behavior
    best.isTraffic = false;
  }
}

// ---------- Run-over detection ----------
function checkRunOver() {
  if (!player.inVehicle) return;
  const v = player.inVehicle;
  if (Math.abs(v.speed) < 4) return;
  for (const ped of peds) {
    if (ped.dead) continue;
    if (dist2d(v.pos.x, v.pos.z, ped.pos.x, ped.pos.z) < 2.2) {
      ped.hit(200);
      money += 25;
      hud.setMoney(money);
      police.addCrime(1.2);
      v.damage(3);
    }
  }
}

// ---------- Day/night ----------
function updateDayNight(dt) {
  gameMinutes = (gameMinutes + dt * (1440 / DAY_LENGTH)) % 1440;
  const t = gameMinutes / 1440; // 0..1
  const sunAngle = (t - 0.25) * Math.PI * 2; // sunrise at 6am
  const sunH = Math.sin(sunAngle);
  const sunX = Math.cos(sunAngle) * 200;

  // sun position relative to player for shadows
  sun.position.set(player.pos.x + sunX, Math.max(sunH * 200, 10), player.pos.z + 80);
  sun.target.position.set(player.pos.x, 0, player.pos.z);

  const dayness = clamp(sunH * 2 + 0.3, 0, 1);
  const duskness = clamp(1 - Math.abs(sunH) * 4, 0, 1) * (sunH > -0.2 ? 1 : 0);

  // colors
  const dayCol = new THREE.Color(0xfff4e0);
  const nightCol = new THREE.Color(0x5a6a9a);
  const duskCol = new THREE.Color(0xff8844);
  sun.color.copy(nightCol).lerp(dayCol, dayness).lerp(duskCol, duskness * 0.5);
  sun.intensity = 0.45 + dayness * 1.0;

  ambient.intensity = 0.32 + dayness * 0.4;
  hemi.intensity = 0.2 + dayness * 0.35;

  // sky
  const skyDay = new THREE.Color(0x87ceeb);
  const skyNight = new THREE.Color(0x1c2742);
  const skyDusk = new THREE.Color(0xe88a4a);
  scene.background.copy(skyNight).lerp(skyDay, dayness).lerp(skyDusk, duskness * 0.4);
  scene.fog.color.copy(scene.background);
  scene.fog.near = raining ? 30 : 80;
  scene.fog.far = raining ? 200 : 500;

  // rain random weather
  rainTarget = Math.random() < 0.002 ? (raining ? 0 : 1) : rainTarget;
  raining = rainTarget > 0.5;
  rain.visible = raining;
  if (raining) {
    const pos = rainGeo.attributes.position;
    for (let i = 0; i < RAIN_COUNT; i++) {
      let y = pos.getY(i) - dt * 40;
      if (y < 0) y = 40;
      pos.setY(i, y);
      // keep rain around player
      pos.setX(i, player.pos.x + rand(-40, 40));
      pos.setZ(i, player.pos.z + rand(-40, 40));
    }
    pos.needsUpdate = true;
  }

  hud.setClock(gameMinutes);
}

// ---------- Weapons: pickups, firing, NPC return fire ----------
function updatePickups(dt, t) {
  if (player.inVehicle) return;
  for (const pk of weaponPickups) {
    if (!pk.mesh.parent) continue;
    pk.mesh.rotation.y += dt * 1.8;
    pk.mesh.position.y = Math.sin(t * 2.5 + pk.mesh.position.x) * 0.12;
    if (dist2d(player.pos.x, player.pos.z, pk.mesh.position.x, pk.mesh.position.z) < 1.8) {
      const isNew = player.giveWeapon(pk.type);
      scene.remove(pk.mesh);
      hud.toast(`${isNew ? 'Picked up' : 'Ammo +'} ${WEAPONS[pk.type].name}${isNew ? '' : ' (+' + WEAPONS[pk.type].ammo + ')'}`);
    }
  }
}

function buildTargets() {
  const targets = [];
  for (const ped of peds) {
    if (ped.dead) continue;
    targets.push({
      pos: new THREE.Vector3(ped.pos.x, ped.pos.y + 1.2, ped.pos.z),
      radius: 0.6, kind: 'ped', ref: ped,
    });
  }
  for (const cop of police.copPeds) {
    if (cop.dead) continue;
    targets.push({
      pos: new THREE.Vector3(cop.pos.x, 1.2, cop.pos.z),
      radius: 0.6, kind: 'cop', ref: cop,
    });
  }
  for (const v of allVehicles) {
    targets.push({
      pos: new THREE.Vector3(v.pos.x, 0.9, v.pos.z),
      radius: 2.4, kind: 'veh', ref: v,
    });
  }
  for (const cop of police.cops) {
    targets.push({
      pos: new THREE.Vector3(cop.pos.x, 0.9, cop.pos.z),
      radius: 2.4, kind: 'copcar', ref: cop,
    });
  }
  return targets;
}

function playerFire() {
  const wdef = player.weaponDef;
  if (!wdef) return;
  if ((player.owned[player.currentWeapon] || 0) <= 0) {
    hud.toast('Out of ammo — find a weapon pickup');
    player.fireTimer = 0.5;
    return;
  }
  player.owned[player.currentWeapon]--;
  player.fireTimer = wdef.fireInterval;
  playerShotTimer = 6;
  police.addCrime(0.35);

  // ray from camera center
  const origin = camera.position.clone();
  const baseDir = new THREE.Vector3();
  camera.getWorldDirection(baseDir);

  // muzzle position for tracer start
  const muzzle = new THREE.Vector3();
  player.weaponRoot.getWorldPosition(muzzle);

  const targets = buildTargets();
  const tmpDir = new THREE.Vector3();

  for (let p = 0; p < wdef.pellets; p++) {
    // apply spread
    tmpDir.copy(baseDir);
    tmpDir.x += rand(-wdef.spread, wdef.spread);
    tmpDir.y += rand(-wdef.spread, wdef.spread);
    tmpDir.z += rand(-wdef.spread, wdef.spread);
    tmpDir.normalize();

    const hit = hitscan(origin, tmpDir, targets, wdef.range);
    spawnTracer(muzzle, hit.point);

    if (hit.target) {
      const tg = hit.target;
      if (tg.kind === 'ped') {
        tg.ref._lastHitPos = player.pos;
        if (tg.ref.hit(wdef.damage * (0.7 + Math.random() * 0.6))) {
          money += 40;
          hud.setMoney(money);
        }
        police.addCrime(0.5);
      } else if (tg.kind === 'cop') {
        tg.ref.health -= wdef.damage;
        police.addCrime(1.2);
        if (tg.ref.health <= 0 && !tg.ref.dead) {
          tg.ref.dead = true;
          tg.ref.mesh.rotation.x = -Math.PI / 2;
          money += 100;
          hud.setMoney(money);
          hud.toast('Police officer down!');
        }
      } else if (tg.kind === 'veh' || tg.kind === 'copcar') {
        tg.ref.damage(wdef.damage * 0.35);
        if (tg.kind === 'copcar') police.addCrime(1.5);
        else police.addCrime(0.4);
      }
    }
  }

  // muzzle flash
  flashLight.position.copy(muzzle);
  flashLife = 0.05;

  // recoil kick
  player.camPitch = clamp(player.camPitch + wdef.kick, -0.15, 1.2);
}

function updateWeaponInput(dt) {
  // weapon switching: 1/2/3 = pistol/shotgun/rifle, Q = cycle owned
  const order = ['pistol', 'shotgun', 'rifle'];
  if (Input.down('Digit1')) { Input.keys['Digit1'] = false; player.selectWeapon('pistol'); }
  if (Input.down('Digit2')) { Input.keys['Digit2'] = false; player.selectWeapon('shotgun'); }
  if (Input.down('Digit3')) { Input.keys['Digit3'] = false; player.selectWeapon('rifle'); }
  if (Input.down('KeyQ')) {
    Input.keys['KeyQ'] = false;
    const owned = order.filter(t => player.owned[t]);
    if (owned.length > 1) {
      const idx = owned.indexOf(player.currentWeapon);
      player.selectWeapon(owned[(idx + 1) % owned.length]);
    } else if (owned.length === 1 && player.currentWeapon) {
      player.holster();
    }
  }

  const wdef = player.weaponDef;
  const mouse = Input.mouseDown(0);
  const wantFire = wdef && player.fireTimer <= 0 &&
    (wdef.auto ? mouse : (mouse && !prevMouseDown));
  if (wantFire) playerFire();
  prevMouseDown = mouse;

  // crosshair + weapon HUD
  const armed = !!wdef && !player.inVehicle;
  hud.crosshair.classList.toggle('hidden', !armed);
  hud.setWeapon(wdef ? wdef.name : null, wdef ? player.owned[player.currentWeapon] : 0);
}

function updateNpcReturnFire(dt) {
  playerShotTimer -= dt;
  const provoked = police.wanted > 0 || playerShotTimer > 0;
  if (!provoked || dead) return;

  const ppos = player.inVehicle ? player.inVehicle.pos : player.pos;

  // armed civilians
  for (const ped of peds) {
    if (!ped.armed || ped.dead) continue;
    const d = dist2d(ped.pos.x, ped.pos.z, ppos.x, ppos.z);
    if (d > 30) continue;
    ped.shootT -= dt;
    if (ped.shootT <= 0) {
      ped.shootT = rand(1.1, 2.4);
      spawnTracer(
        new THREE.Vector3(ped.pos.x, 1.4, ped.pos.z),
        new THREE.Vector3(ppos.x, 1.2, ppos.z),
        0xff6644
      );
      if (Math.random() < 0.45) player.takeDamage(rand(4, 9));
    }
  }

  // police foot officers shoot when wanted is high
  if (police.wanted >= 2) {
    for (const cop of police.copPeds) {
      if (cop.dead) continue;
      const d = dist2d(cop.pos.x, cop.pos.z, ppos.x, ppos.z);
      if (d > 45) continue;
      cop.shootT -= dt;
      if (cop.shootT <= 0) {
        cop.shootT = rand(0.9, 1.8);
        spawnTracer(
          new THREE.Vector3(cop.pos.x, 1.4, cop.pos.z),
          new THREE.Vector3(ppos.x, 1.2, ppos.z),
          0x66aaff
        );
        if (Math.random() < 0.55) player.takeDamage(rand(6, 13));
      }
    }
  }
}

// ---------- Main loop ----------
const clock = new THREE.Clock();
let frame = 0;
let gameT = 0;

function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.05);
  frame++;

  if (paused || dead) { renderer.render(scene, camera); return; }

  // E key: enter/exit vehicle
  enterCooldown -= dt;
  if (Input.down('KeyE') && enterCooldown <= 0) {
    Input.keys['KeyE'] = false;
    enterCooldown = 0.4;
    tryEnterExit();
  }
  // H: horn
  if (Input.down('KeyH')) { Input.keys['KeyH'] = false; /* horn sound hook */ }

  if (player.inVehicle) {
    player.inVehicle.drive(dt);
    hud.setSpeed(Math.abs(player.inVehicle.speed) * 3.6, true);
    // camera chase vehicle
    const v = player.inVehicle;
    const camBack = 9, camUp = 4;
    const cx = v.pos.x - Math.sin(v.heading) * camBack;
    const cz = v.pos.z - Math.cos(v.heading) * camBack;
    camera.position.lerp(new THREE.Vector3(cx, camUp, cz), Math.min(1, 6 * dt));
    camera.lookAt(v.pos.x + Math.sin(v.heading) * 4, 1.5, v.pos.z + Math.cos(v.heading) * 4);
    checkRunOver();
  } else {
    player.update(dt, camera);
    hud.setSpeed(0, false);
    updateWeaponInput(dt);
  }

  gameT += dt;
  updatePickups(dt, gameT);
  updateNpcReturnFire(dt);
  updateTracers(dt);

  // traffic AI (skip player-driven and wrecked)
  for (const v of allVehicles) {
    if (v.driver === 'player' || !v.isTraffic || v.maxSpeed <= 0) continue;
    v.driveTraffic(dt, player.pos);
  }

  // peds
  for (const ped of peds) ped.update(dt, player.pos, city);

  // police
  police.update(dt);
  if (police.busted && !dead) {
    dead = true;
    document.getElementById('death-reason').textContent =
      police.wanted >= 3 ? 'The police rammed you off the road.' : 'The police caught you on foot.';
    document.getElementById('death-screen').classList.remove('hidden');
    document.exitPointerLock();
    money = Math.max(0, money - 200); // fine
    hud.setMoney(money);
  }

  // player death by damage
  if (player.dead && !dead) {
    dead = true;
    document.getElementById('death-reason').textContent = 'You were beaten to death on the streets.';
    document.getElementById('death-screen').classList.remove('hidden');
    document.exitPointerLock();
  }

  // enter prompt
  if (!player.inVehicle) {
    let near = false;
    for (const v of allVehicles) {
      if (dist2d(player.pos.x, player.pos.z, v.pos.x, v.pos.z) < 3.5) { near = true; break; }
    }
    hud.setPrompt(near ? '<b>E</b> — Enter vehicle' : null);
  } else {
    hud.setPrompt('<b>E</b> — Exit vehicle &nbsp; <b>Space</b> — Handbrake &nbsp; <b>W/S</b> — Accelerate/Reverse &nbsp; <b>A/D</b> — Steer');
  }

  // missions
  missions.update(dt, performance.now() / 1000);

  updateDayNight(dt);
  hud.setBars(player.health, player.maxHealth, player.stamina, player.maxStamina, player.armor);
  hud.setStars(police.wanted);
  hud.setMoney(money);

  // minimap every other frame
  if (frame % 2 === 0) hud.drawMinimap(player, city, allVehicles, peds, police, missions.marker);
  if (mapOpen) hud.drawBigMap(player, city);

  renderer.render(scene, camera);
}
animate();

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});
