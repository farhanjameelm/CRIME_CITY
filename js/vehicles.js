import * as THREE from 'three';
import { Input } from './input.js';
import { createCarMesh, collideCircle, clamp, lerp, rand, pick } from './utils.js';
import { roadPos, GRID } from './city.js';

const CAR_COLORS = [0xc0392b, 0x2980b9, 0xf1c40f, 0x27ae60, 0xecf0f1, 0x2c3e50, 0xe67e22, 0x8e44ad, 0xd35400, 0x16a085];

export class Vehicle {
  constructor(scene, city, { x, z, heading = 0, color, taxi = false, police = false, isTraffic = true } = {}) {
    this.city = city;
    this.mesh = createCarMesh(color ?? pick(CAR_COLORS), { taxi, police });
    scene.add(this.mesh);
    this.pos = new THREE.Vector3(x, 0, z);
    this.heading = heading;
    this.speed = 0;
    this.maxSpeed = police ? 22 : rand(14, 20);
    this.health = 100;
    this.isTraffic = isTraffic;
    this.isPolice = police;
    this.taxi = taxi;
    this.driver = null; // 'player' or null
    this.trafficNode = null;
    this.trafficTarget = null;
    this.wheelSpin = 0;
    this.honkT = 0;
  }

  get forward() {
    return new THREE.Vector3(Math.sin(this.heading), 0, Math.cos(this.heading));
  }

  // ---------- Player driving ----------
  drive(dt) {
    const fwd = Input.down('KeyW') ? 1 : 0;
    const rev = Input.down('KeyS') ? 1 : 0;
    const steer = (Input.down('KeyA') ? 1 : 0) - (Input.down('KeyD') ? 1 : 0);
    const handbrake = Input.down('Space');

    const accel = 14;
    if (fwd) this.speed += accel * dt;
    else if (rev) this.speed -= (this.speed > 1 ? 20 : 8) * dt;
    else this.speed -= Math.sign(this.speed) * Math.min(Math.abs(this.speed), 6 * dt);

    this.speed = clamp(this.speed, -8, this.maxSpeed);
    if (handbrake) this.speed -= Math.sign(this.speed) * Math.min(Math.abs(this.speed), 30 * dt);

    // steering (less at high speed); sign of speed flips direction in reverse
    const steerPower = 1.8 * clamp(1.2 - Math.abs(this.speed) / 30, 0.3, 1);
    this.heading += steer * steerPower * dt * Math.sign(this.speed || 1);

    const fx = Math.sin(this.heading), fz = Math.cos(this.heading);
    this.pos.x += fx * this.speed * dt;
    this.pos.z += fz * this.speed * dt;
    collideCircle(this.pos, 1.6, this.city.colliders);

    // water block
    if (this.pos.z > this.city.WATER_Z - 4) {
      this.pos.z = this.city.WATER_Z - 4;
      this.speed *= 0.5;
    }

    this.updateMesh(dt);
  }

  // ---------- Traffic AI: follow road graph ----------
  initTraffic() {
    // pick nearest node
    let best = 0, bd = Infinity;
    this.city.nodes.forEach((n, i) => {
      const d = (n.x - this.pos.x) ** 2 + (n.z - this.pos.z) ** 2;
      if (d < bd) { bd = d; best = i; }
    });
    this.trafficNode = best;
    this.pickNextNode();
  }

  pickNextNode() {
    const adj = [];
    for (const [a, b] of this.city.edges) {
      if (a === this.trafficNode) adj.push(b);
      else if (b === this.trafficNode) adj.push(a);
    }
    if (!adj.length) { this.trafficTarget = null; return; }
    // don't U-turn unless dead end
    let next = pick(adj);
    if (adj.length > 1 && next === this.lastNode) next = pick(adj.filter(n => n !== this.lastNode));
    this.lastNode = this.trafficNode;
    this.trafficNode = next;
    const n = this.city.nodes[next];
    this.trafficTarget = new THREE.Vector3(n.x, 0, n.z);
  }

  driveTraffic(dt, playerPos) {
    if (!this.trafficTarget) { this.initTraffic(); return; }
    const t = this.trafficTarget;
    const dx = t.x - this.pos.x, dz = t.z - this.pos.z;
    const dist = Math.hypot(dx, dz);

    if (dist < 3) { this.pickNextNode(); return; }

    const desired = Math.atan2(dx, dz);
    let dh = desired - this.heading;
    while (dh > Math.PI) dh -= Math.PI * 2;
    while (dh < -Math.PI) dh += Math.PI * 2;
    this.heading += clamp(dh, -1.6 * dt, 1.6 * dt);

    // slow near player or other cars
    let targetSpeed = this.maxSpeed * 0.55;
    const pd = Math.hypot(playerPos.x - this.pos.x, playerPos.z - this.pos.z);
    if (pd < 8) targetSpeed = Math.min(targetSpeed, 3);
    this.speed = lerp(this.speed, targetSpeed, Math.min(1, 2 * dt));

    const fx = Math.sin(this.heading), fz = Math.cos(this.heading);
    this.pos.x += fx * this.speed * dt;
    this.pos.z += fz * this.speed * dt;
    collideCircle(this.pos, 1.6, this.city.colliders);
    this.updateMesh(dt);
  }

  // ---------- Police chase ----------
  drivePolice(dt, targetPos) {
    const dx = targetPos.x - this.pos.x, dz = targetPos.z - this.pos.z;
    const dist = Math.hypot(dx, dz);
    const desired = Math.atan2(dx, dz);
    let dh = desired - this.heading;
    while (dh > Math.PI) dh -= Math.PI * 2;
    while (dh < -Math.PI) dh += Math.PI * 2;
    this.heading += clamp(dh, -2.4 * dt, 2.4 * dt);

    const wantSpeed = dist > 6 ? this.maxSpeed : 4;
    this.speed = lerp(this.speed, wantSpeed, Math.min(1, 1.5 * dt));

    const fx = Math.sin(this.heading), fz = Math.cos(this.heading);
    this.pos.x += fx * this.speed * dt;
    this.pos.z += fz * this.speed * dt;
    collideCircle(this.pos, 1.6, this.city.colliders);
    if (this.pos.z > this.city.WATER_Z - 4) { this.pos.z = this.city.WATER_Z - 4; this.speed *= 0.5; }
    this.updateMesh(dt);

    // ram damage
    if (dist < 3.2 && Math.abs(this.speed) > 6) {
      return true; // signal collision
    }
    return false;
  }

  updateMesh(dt) {
    this.mesh.position.set(this.pos.x, 0, this.pos.z);
    this.mesh.rotation.y = this.heading;
    this.wheelSpin += this.speed * dt * 2;
    for (const w of this.mesh.userData.wheels) w.rotation.x = this.wheelSpin;
    if (this.mesh.userData.lightbar) {
      const lb = this.mesh.userData.lightbar;
      lb.t += dt * 8;
      const on = Math.sin(lb.t) > 0;
      lb.red.material.color.setHex(on ? 0xff2222 : 0x440000);
      lb.blue.material.color.setHex(on ? 0x001144 : 0x2244ff);
    }
  }

  damage(amount) {
    this.health -= amount;
    if (this.health <= 0) {
      // burnt out — darken and stop
      this.mesh.traverse(o => { if (o.isMesh && o.material.color) o.material.color.multiplyScalar(0.3); });
      this.maxSpeed = 0;
      this.isTraffic = false;
      return true;
    }
    return false;
  }

  dispose(scene) {
    scene.remove(this.mesh);
  }
}

export function spawnTraffic(scene, city, count = 22) {
  const vehicles = [];
  for (let i = 0; i < count; i++) {
    // spawn on random road node
    const n = city.nodes[randIntSafe(city.nodes.length)];
    const v = new Vehicle(scene, city, {
      x: n.x + rand(-4, 4), z: n.z + rand(-4, 4),
      heading: rand(0, Math.PI * 2),
      color: pick(CAR_COLORS),
      isTraffic: true,
    });
    v.initTraffic();
    vehicles.push(v);
  }
  return vehicles;
}

function randIntSafe(n) { return Math.floor(Math.random() * n); }
