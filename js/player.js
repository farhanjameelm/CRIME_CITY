import * as THREE from 'three';
import { Input } from './input.js';
import { createHumanoid, collideCircle, clamp, lerp } from './utils.js';
import { WEAPONS, createWeaponMesh } from './weapons.js';

export class Player {
  constructor(scene, city) {
    this.city = city;
    this.mesh = createHumanoid({ shirt: 0xd4a017, pants: 0x2a3a5a }); // yellow tee, jeans — Mumbai local vibe
    scene.add(this.mesh);

    this.pos = new THREE.Vector3(roadPosSafe(city, 4, 4), 0, roadPosSafe(city, 4, 4));
    this.vel = new THREE.Vector3();
    this.heading = 0;         // facing
    this.camYaw = Math.PI;    // camera behind
    this.camPitch = 0.32;

    this.health = 100; this.maxHealth = 100;
    this.stamina = 100; this.maxStamina = 100;
    this.armor = 0;

    this.crouching = false;
    this.sprinting = false;
    this.onGround = true;
    this.vy = 0;
    this.dead = false;

    this.punchCooldown = 0;
    this.punchAnim = 0;
    this.inVehicle = null;

    // weapons
    this.owned = {};        // type -> ammo remaining
    this.currentWeapon = null;
    this.weaponRoot = new THREE.Group();
    this.weaponRoot.position.set(0, -0.72, 0.08);
    this.weaponRoot.rotation.y = Math.PI; // guns modeled pointing -z, flip to +z
    this.mesh.userData.armR.add(this.weaponRoot);
    this.weaponRoot.visible = false;
    this.fireTimer = 0;

    this.walkPhase = 0;
  }

  get speed() { return Math.hypot(this.vel.x, this.vel.z); }

  update(dt, camera) {
    if (this.dead) return;
    const { colliders } = this.city;

    // ---- Camera orbit from mouse ----
    const { dx, dy } = Input.consumeMouse();
    this.camYaw -= dx * 0.0026;
    this.camPitch = clamp(this.camPitch + dy * 0.0022, -0.15, 1.1);

    // ---- Movement input ----
    let ix = 0, iz = 0;
    if (Input.down('KeyW')) iz -= 1;
    if (Input.down('KeyS')) iz += 1;
    if (Input.down('KeyA')) ix -= 1;
    if (Input.down('KeyD')) ix += 1;
    const hasInput = (ix !== 0 || iz !== 0);

    this.crouching = Input.down('KeyC');
    this.sprinting = Input.down('ShiftLeft') && hasInput && !this.crouching && this.stamina > 1;

    // camera-relative move dir
    const sin = Math.sin(this.camYaw), cos = Math.cos(this.camYaw);
    // forward on ground plane for camera yaw
    const fwdX = -sin, fwdZ = -cos;
    const rightX = cos, rightZ = -sin;
    let mx = fwdX * -iz + rightX * ix;
    let mz = fwdZ * -iz + rightZ * ix;
    const ml = Math.hypot(mx, mz);
    if (ml > 0) { mx /= ml; mz /= ml; }

    // speeds
    let maxSpeed = this.crouching ? 1.6 : this.sprinting ? 8.5 : 4.2;
    const accel = this.onGround ? 14 : 4;

    // stamina drain/regen
    if (this.sprinting && hasInput) this.stamina = Math.max(0, this.stamina - 18 * dt);
    else this.stamina = Math.min(this.maxStamina, this.stamina + 12 * dt);

    // smooth velocity
    this.vel.x = lerp(this.vel.x, mx * maxSpeed, Math.min(1, accel * dt));
    this.vel.z = lerp(this.vel.z, mz * maxSpeed, Math.min(1, accel * dt));

    // gravity + jump
    if (Input.down('Space') && this.onGround && !this.crouching) {
      this.vy = 7.5; this.onGround = false;
    }
    this.vy -= 22 * dt;
    this.pos.y += this.vy * dt;
    if (this.pos.y <= 0) { this.pos.y = 0; this.vy = 0; this.onGround = true; }

    // integrate + collide
    this.pos.x += this.vel.x * dt;
    this.pos.z += this.vel.z * dt;
    collideCircle(this.pos, 0.45, colliders);

    // facing: face movement dir (or camera when punching)
    if (hasInput) {
      const target = Math.atan2(mx, mz);
      this.heading = lerpAngle(this.heading, target, Math.min(1, 12 * dt));
    }

    // ---- Punch ----
    this.punchCooldown -= dt;
    this.fireTimer -= dt;
    if (Input.down('KeyF') && this.punchCooldown <= 0) {
      this.punchCooldown = 0.45;
      this.punchAnim = 0.35;
      Input.keys['KeyF'] = false;
      this.onPunch?.();
    }
    if (this.punchAnim > 0) this.punchAnim -= dt;

    // ---- Apply to mesh ----
    this.mesh.position.copy(this.pos);
    this.mesh.rotation.y = this.heading;
    this.animate(dt);

    // ---- Camera ----
    const camDist = this.crouching ? 3.2 : 4.6;
    const camH = this.crouching ? 1.4 : 2.2;
    const cx = this.pos.x + Math.sin(this.camYaw) * Math.cos(this.camPitch) * camDist;
    const cz = this.pos.z + Math.cos(this.camYaw) * Math.cos(this.camPitch) * camDist;
    const cy = this.pos.y + camH + Math.sin(this.camPitch) * camDist;
    camera.position.lerp(new THREE.Vector3(cx, Math.max(cy, 0.6), cz), Math.min(1, 10 * dt));
    camera.lookAt(this.pos.x, this.pos.y + 1.4, this.pos.z);
  }

  animate(dt) {
    const u = this.mesh.userData;
    const spd = this.speed;
    this.walkPhase += spd * dt * 2.2;
    const swing = Math.sin(this.walkPhase) * clamp(spd / 5, 0, 1) * 0.7;

    if (this.punchAnim > 0) {
      // right arm punch forward
      const t = 1 - this.punchAnim / 0.35;
      u.armR.rotation.x = -Math.PI * 0.9 * Math.sin(t * Math.PI);
      u.armL.rotation.x = swing * 0.4;
    } else {
      u.armR.rotation.x = -swing;
      u.armL.rotation.x = swing;
    }
    u.legL.rotation.x = swing * 1.1;
    u.legR.rotation.x = -swing * 1.1;

    // crouch pose
    const crouchDrop = this.crouching ? 0.45 : 0;
    this.mesh.position.y = this.pos.y - crouchDrop;
    u.torso.scale.y = this.crouching ? 0.75 : 1;
    u.head.position.y = this.crouching ? 1.45 : 1.72;

    // airborne pose
    if (!this.onGround) {
      u.legL.rotation.x = 0.5; u.legR.rotation.x = -0.3;
      u.armL.rotation.x = -0.8; u.armR.rotation.x = -0.8;
    }
  }

  // ---------- Weapons ----------
  giveWeapon(type) {
    const isNew = !this.owned[type];
    this.owned[type] = (this.owned[type] || 0) + WEAPONS[type].ammo;
    if (!this.currentWeapon) this.selectWeapon(type);
    return isNew;
  }

  selectWeapon(type) {
    if (!this.owned[type]) return;
    this.currentWeapon = type;
    // rebuild weapon mesh
    while (this.weaponRoot.children.length) this.weaponRoot.remove(this.weaponRoot.children[0]);
    this.weaponRoot.add(createWeaponMesh(type));
    this.weaponRoot.visible = true;
  }

  holster() {
    this.currentWeapon = null;
    this.weaponRoot.visible = false;
    while (this.weaponRoot.children.length) this.weaponRoot.remove(this.weaponRoot.children[0]);
  }

  get weaponDef() { return this.currentWeapon ? WEAPONS[this.currentWeapon] : null; }

  takeDamage(amount) {
    if (this.dead) return;
    const absorbed = Math.min(this.armor, amount * 0.6);
    this.armor -= absorbed;
    this.health -= (amount - absorbed);
    if (this.health <= 0) { this.health = 0; this.dead = true; }
  }

  heal(v) { this.health = Math.min(this.maxHealth, this.health + v); }

  respawn(x, z) {
    this.pos.set(x, 0, z);
    this.vel.set(0, 0, 0);
    this.health = this.maxHealth;
    this.stamina = this.maxStamina;
    this.dead = false;
  }
}

function roadPosSafe(city, i, j) {
  return city.roadPos(i);
}

function lerpAngle(a, b, t) {
  let d = b - a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return a + d * t;
}
