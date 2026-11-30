import * as THREE from 'three';
import { Vehicle } from './vehicles.js';
import { createHumanoid, rand, clamp } from './utils.js';
import { createWeaponMesh } from './weapons.js';

// Wanted system: stars 0-5, police spawn & chase, bust/arrest logic
export class PoliceSystem {
  constructor(scene, city, player, peds) {
    this.scene = scene;
    this.city = city;
    this.player = player;
    this.peds = peds;
    this.wanted = 0;          // 0..5
    this.heat = 0;            // builds crimes
    this.cops = [];           // police vehicles
    this.copPeds = [];        // on-foot cops
    this.busted = false;
    this.bustT = 0;
    this.decayT = 0;
  }

  addCrime(amount = 1) {
    this.heat += amount;
    this.updateWantedLevel();
  }

  updateWantedLevel() {
    const thresholds = [0, 1, 2.5, 4.5, 7, 10];
    let lvl = 0;
    for (let i = 0; i < thresholds.length; i++) if (this.heat >= thresholds[i]) lvl = i;
    this.wanted = clamp(lvl, 0, 5);
  }

  get active() { return this.wanted > 0; }

  update(dt) {
    if (this.busted) {
      this.bustT += dt;
      return this.bustT > 3;
    }

    // decay heat when not committing crimes
    this.decayT += dt;
    if (this.decayT > 6 && this.wanted > 0) {
      this.heat = Math.max(0, this.heat - dt * 0.15);
      this.updateWantedLevel();
    }

    // maintain police presence
    const desiredCars = [0, 1, 2, 3, 4, 6][this.wanted];
    const desiredPeds = [0, 0, 1, 2, 3, 4][this.wanted];

    while (this.cops.length < desiredCars) this.spawnCopCar();
    while (this.copPeds.length < desiredPeds) this.spawnCopPed();
    // remove extras
    while (this.cops.length > desiredCars) this.cops.pop().dispose(this.scene);
    while (this.copPeds.length > desiredPeds) {
      const c = this.copPeds.pop();
      this.scene.remove(c.mesh);
    }

    const targetPos = this.player.inVehicle ? this.player.inVehicle.pos : this.player.pos;

    // update cop cars
    for (const cop of this.cops) {
      const rammed = cop.drivePolice(dt, targetPos);
      if (rammed && this.player.inVehicle) {
        this.player.inVehicle.damage(8);
        this.player.takeDamage(4);
      }
      // busted check: cop close & player slow/on foot
      const d = Math.hypot(cop.pos.x - targetPos.x, cop.pos.z - targetPos.z);
      if (d < 3 && (!this.player.inVehicle || Math.abs(this.player.inVehicle.speed) < 2)) {
        this.busted = true;
      }
    }

    // update cop peds (chase on foot)
    for (const cop of this.copPeds) {
      if (cop.dead) continue;
      const dx = targetPos.x - cop.pos.x, dz = targetPos.z - cop.pos.z;
      const d = Math.hypot(dx, dz);
      if (d > 1.2) {
        cop.heading = Math.atan2(dx, dz);
        cop.pos.x += Math.sin(cop.heading) * 4.5 * dt;
        cop.pos.z += Math.cos(cop.heading) * 4.5 * dt;
      }
      cop.mesh.position.copy(cop.pos);
      cop.mesh.rotation.y = cop.heading;
      // punch player if close
      if (d < 1.6) {
        this.player.takeDamage(6 * dt * 10);
        this.busted = true;
      }
    }
  }

  spawnCopCar() {
    // spawn on road near player but offscreen-ish
    const ang = rand(0, Math.PI * 2);
    const dist = rand(60, 120);
    let x = this.player.pos.x + Math.cos(ang) * dist;
    let z = this.player.pos.z + Math.sin(ang) * dist;
    const b = this.city.HALF;
    x = clamp(x, -b, b); z = clamp(z, -b, this.city.WATER_Z - 10);
    const v = new Vehicle(this.scene, this.city, {
      x, z, heading: rand(0, Math.PI * 2),
      color: 0xf1f1f1, police: true, isTraffic: false,
    });
    v.maxSpeed = 24;
    this.cops.push(v);
  }

  spawnCopPed() {
    const mesh = createHumanoid({ shirt: 0x1a3a8a, pants: 0x1a1a2a, skin: 0xc98d64 });
    // add cap
    const cap = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.1, 0.34),
      new THREE.MeshStandardMaterial({ color: 0x1a3a8a }));
    cap.position.y = 1.95;
    mesh.add(cap);
    this.scene.add(mesh);
    const ang = rand(0, Math.PI * 2);
    const d = rand(30, 60);
    const gun = createWeaponMesh('pistol');
    gun.scale.setScalar(1.2);
    gun.position.set(0, -0.72, 0.08);
    gun.rotation.y = Math.PI;
    mesh.userData.armR.add(gun);
    this.copPeds.push({
      mesh,
      pos: new THREE.Vector3(
        clamp(this.player.pos.x + Math.cos(ang) * d, -this.city.HALF, this.city.HALF),
        0,
        clamp(this.player.pos.z + Math.sin(ang) * d, -this.city.HALF, this.city.WATER_Z - 10)
      ),
      heading: 0,
      health: 80,
      dead: false,
      shootT: rand(0.5, 1.5),
    });
  }

  clear() {
    for (const c of this.cops) c.dispose(this.scene);
    for (const c of this.copPeds) this.scene.remove(c.mesh);
    this.cops = []; this.copPeds = [];
    this.wanted = 0; this.heat = 0; this.busted = false; this.bustT = 0;
  }
}
