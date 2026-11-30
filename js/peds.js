import * as THREE from 'three';
import { createHumanoid, collideCircle, clamp, lerp, rand, pick } from './utils.js';
import { createWeaponMesh } from './weapons.js';
import { roadPos, GRID, districtAt } from './city.js';

const SHIRTS = [0xc0392b, 0x2980b9, 0x27ae60, 0xf39c12, 0x8e44ad, 0xecf0f1, 0xe67e22, 0x16a085, 0xd35400, 0x2c3e50];
const PANTS = [0x2c3e50, 0x34495e, 0x5d4037, 0x455a64, 0x212121];

export class Pedestrian {
  constructor(scene, city) {
    const district = pick(['residential', 'market', 'downtown', 'slums']);
    const shirt = district === 'wealthy' ? pick([0xf5f5f5, 0xe8d5b7]) : pick(SHIRTS);
    this.mesh = createHumanoid({
      shirt, pants: pick(PANTS),
      skin: pick([0xc98d64, 0xa06a42, 0x8d5524, 0xe0ac69]),
    });
    scene.add(this.mesh);

    // spawn on sidewalk near a random road
    const i = Math.floor(rand(0, GRID)), j = Math.floor(rand(0, GRID));
    const rx = roadPos(i), rz = roadPos(j);
    const side = Math.random() < 0.5;
    this.pos = new THREE.Vector3(
      rx + (side ? 1 : -1) * (city.ROAD / 2 + 2.5) + rand(-6, 6),
      0,
      rz + (side ? rand(-6, 6) : (Math.random() < 0.5 ? 1 : -1) * (city.ROAD / 2 + 2.5))
    );
    this.heading = rand(0, Math.PI * 2);
    this.speed = rand(0.8, 1.8);
    this.state = 'walk'; // walk | flee | dead
    this.health = 40;
    this.dead = false;
    this.fleeDir = null;
    this.deadT = 0;
    this.walkPhase = rand(0, 10);
    this.pauseT = rand(0, 4);
    this.district = district;

    // some pedestrians carry firearms
    this.armed = Math.random() < 0.3;
    this.shootT = rand(0.5, 2.5);
    this.health = this.armed ? 70 : 40;
    if (this.armed) {
      const gun = createWeaponMesh('pistol');
      gun.scale.setScalar(1.2);
      gun.position.set(0, -0.72, 0.08);
      gun.rotation.y = Math.PI;
      this.mesh.userData.armR.add(gun);
    }
  }

  update(dt, playerPos, city) {
    if (this.dead) {
      this.deadT += dt;
      // fall over
      const t = Math.min(1, this.deadT * 3);
      this.mesh.rotation.x = -t * Math.PI / 2 * 0.9;
      if (this.deadT > 12) this.mesh.position.y = -0.3;
      return;
    }

    const u = this.mesh.userData;
    let moving = false;

    if (this.state === 'flee') {
      // run away from threat
      const dx = this.pos.x - playerPos.x, dz = this.pos.z - playerPos.z;
      const d = Math.hypot(dx, dz) || 1;
      this.heading = Math.atan2(dx / d, dz / d);
      this.speed = 6;
      if (d > 40) this.state = 'walk';
    } else {
      // wander: pause sometimes, then pick direction along sidewalk
      this.pauseT -= dt;
      if (this.pauseT <= 0) {
        this.pauseT = rand(1, 6);
        this.heading = rand(0, Math.PI * 2);
        this.speed = rand(0.5, 1.8);
      }
      // stay near roads: snap-ish steering toward nearest road line
      this.speed = 1.2;
    }

    const fx = Math.sin(this.heading), fz = Math.cos(this.heading);
    this.pos.x += fx * this.speed * dt;
    this.pos.z += fz * this.speed * dt;
    collideCircle(this.pos, 0.4, city.colliders);

    // keep inside world
    const b = city.HALF + 10;
    this.pos.x = clamp(this.pos.x, -b, b);
    this.pos.z = clamp(this.pos.z, -b, city.WATER_Z - 6);

    // animate limbs
    this.walkPhase += this.speed * dt * 2.4;
    const swing = Math.sin(this.walkPhase) * clamp(this.speed / 3, 0, 1) * 0.8;
    u.legL.rotation.x = swing; u.legR.rotation.x = -swing;
    u.armL.rotation.x = -swing * 0.8; u.armR.rotation.x = swing * 0.8;

    this.mesh.position.copy(this.pos);
    this.mesh.rotation.y = this.heading;
  }

  fleeFrom(pos) {
    if (this.dead) return;
    const d = Math.hypot(this.pos.x - pos.x, this.pos.z - pos.z);
    if (d < 15 && this.state !== 'flee') this.state = 'flee';
  }

  hit(damage) {
    if (this.dead) return false;
    this.health -= damage;
    if (this.health <= 0) { this.dead = true; this.deadT = 0; return true; }
    this.fleeFrom(this._lastHitPos || this.pos);
    return false;
  }

  dispose(scene) { scene.remove(this.mesh); }
}

export function spawnPeds(scene, city, count = 40) {
  const peds = [];
  for (let i = 0; i < count; i++) peds.push(new Pedestrian(scene, city));
  return peds;
}
