import * as THREE from 'three';
import { dist2d, clamp } from './utils.js';

// ---------- Mission framework ----------
// Missions are data-driven: position marker, travel-to objective, reward.
// Expand by adding new defs — each supports type 'goto' now, easy to add
// 'collect', 'defend', 'drive' etc. later.

function makeBeacon(scene) {
  const geo = new THREE.CylinderGeometry(1.6, 1.6, 30, 16, 1, true);
  const mat = new THREE.MeshBasicMaterial({
    color: 0xffd23f, transparent: true, opacity: 0.35,
    side: THREE.DoubleSide, depthWrite: false,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.visible = false;
  scene.add(mesh);
  // base ring
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(2.2, 3.0, 32),
    new THREE.MeshBasicMaterial({ color: 0xffd23f, transparent: true, opacity: 0.8, side: THREE.DoubleSide })
  );
  ring.rotation.x = -Math.PI / 2;
  ring.visible = false;
  scene.add(ring);
  return { mesh, ring };
}

export class MissionSystem {
  constructor(scene, city, player, hud, onReward) {
    this.scene = scene;
    this.city = city;
    this.player = player;
    this.hud = hud;
    this.onReward = onReward;
    this.beacon = makeBeacon(scene);

    const rp = city.roadPos.bind(city);
    this.missions = [
      {
        id: 'first_fare',
        title: 'MISSION 1 — FIRST FARE',
        desc: 'A taxi dispatcher needs you to check a fare drop-off in the market district.',
        marker: new THREE.Vector3(rp(6), 0, rp(6)),
        radius: 6,
        reward: 500,
        state: 'available', // available | active | done
      },
      {
        id: 'slum_courier',
        title: 'MISSION 2 — SLUM COURIER',
        desc: 'Deliver a package deep into the slums. Watch your back — territory is contested.',
        marker: new THREE.Vector3(rp(1), 0, rp(8)),
        radius: 6,
        reward: 900,
        state: 'locked',
      },
      {
        id: 'beach_drop',
        title: 'MISSION 3 — BEACH DROP',
        desc: 'A contact is waiting on the beach promenade. Keep it quiet.',
        marker: new THREE.Vector3(0, 0, city.WATER_Z - 20),
        radius: 8,
        reward: 1500,
        state: 'locked',
      },
      {
        id: 'downtown_score',
        title: 'MISSION 4 — DOWNTOWN SCORE',
        desc: 'Meet your contact atop the financial district. This one pays well.',
        marker: new THREE.Vector3(rp(4), 0, rp(4)),
        radius: 7,
        reward: 2500,
        state: 'locked',
      },
    ];
    this.active = null;
    this.completed = 0;
  }

  // called once at game start / on respawn
  startFirst() {
    const m = this.missions[0];
    m.state = 'active';
    this.active = m;
    this.showBriefing(m);
  }

  showBriefing(m) {
    this.hud.setObjective(`📍 ${m.title}: ${m.desc}`);
  }

  complete(m) {
    m.state = 'done';
    this.completed++;
    this.onReward(m.reward);
    this.hud.setObjective(`✔ ${m.title} COMPLETE — ₹${m.reward.toLocaleString('en-IN')} earned. New contact marked.`);
    // unlock next
    const idx = this.missions.indexOf(m);
    const next = this.missions[idx + 1];
    if (next && next.state === 'locked') {
      next.state = 'available';
      setTimeout(() => {
        next.state = 'active';
        this.active = next;
        this.showBriefing(next);
      }, 4000);
    } else {
      this.active = null;
      setTimeout(() => this.hud.setObjective(null), 5000);
    }
    this.beacon.mesh.visible = false;
    this.beacon.ring.visible = false;
  }

  update(dt, t) {
    const m = this.active;
    if (!m) return;

    // position beacon
    this.beacon.mesh.position.set(m.marker.x, 15, m.marker.z);
    this.beacon.ring.position.set(m.marker.x, 0.15, m.marker.z);
    this.beacon.mesh.visible = true;
    this.beacon.ring.visible = true;
    const pulse = 0.25 + Math.sin(t * 3) * 0.12;
    this.beacon.mesh.material.opacity = pulse;
    const rs = 1 + Math.sin(t * 3) * 0.15;
    this.beacon.ring.scale.set(rs, rs, 1);

    // distance check (player pos or vehicle pos)
    const p = this.player.inVehicle ? this.player.inVehicle.pos : this.player.pos;
    const d = dist2d(p.x, p.z, m.marker.x, m.marker.z);

    // objective text with distance
    this.hud.setObjective(`📍 ${m.title} — ${Math.round(d)}m away`);

    if (d < m.radius) this.complete(m);
  }

  // expose active marker for minimap
  get marker() { return this.active ? this.active.marker : null; }
}
