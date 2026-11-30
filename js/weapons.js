import * as THREE from 'three';
import { makeMat } from './utils.js';

// ---------- Weapon definitions ----------
export const WEAPONS = {
  pistol: {
    name: 'Pistol',
    damage: 22,
    pellets: 1,
    spread: 0.012,
    fireInterval: 0.28,
    auto: false,
    range: 120,
    ammo: 48,
    kick: 0.012,
  },
  shotgun: {
    name: 'Shotgun',
    damage: 12,
    pellets: 6,
    spread: 0.07,
    fireInterval: 0.85,
    auto: false,
    range: 35,
    ammo: 24,
    kick: 0.05,
  },
  rifle: {
    name: 'Rifle',
    damage: 26,
    pellets: 1,
    spread: 0.02,
    fireInterval: 0.11,
    auto: true,
    range: 160,
    ammo: 90,
    kick: 0.008,
  },
};

// ---------- Weapon mesh factory ----------
export function createWeaponMesh(type) {
  const g = new THREE.Group();
  const mMetal = makeMat(0x2a2a2e, { metal: 0.8, rough: 0.3 });
  const mWood = makeMat(0x5a3a22, { rough: 0.8 });
  const mAccent = makeMat(0x8a8a92, { metal: 0.7, rough: 0.4 });

  if (type === 'pistol') {
    const slide = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.07, 0.28), mMetal);
    slide.position.set(0, 0.04, -0.1);
    const grip = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.14, 0.07), mWood);
    grip.position.set(0, -0.04, 0.03);
    grip.rotation.x = 0.25;
    g.add(slide, grip);
  } else if (type === 'shotgun') {
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.7, 8), mMetal);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.03, -0.25);
    const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.55, 8), mAccent);
    tube.rotation.x = Math.PI / 2;
    tube.position.set(0, -0.01, -0.2);
    const stock = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.1, 0.25), mWood);
    stock.position.set(0, -0.03, 0.28);
    g.add(barrel, tube, stock);
  } else if (type === 'rifle') {
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.09, 0.55), mMetal);
    body.position.set(0, 0, -0.1);
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.35, 8), mAccent);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.01, -0.55);
    const mag = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.16, 0.08), mMetal);
    mag.position.set(0, -0.11, -0.05);
    const stock = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.08, 0.22), mWood);
    stock.position.set(0, -0.01, 0.32);
    g.add(body, barrel, mag, stock);
  }
  return g;
}

// ---------- Weapon pickup mesh (glowing crate) ----------
export function createPickupMesh(type) {
  const g = new THREE.Group();
  const colors = { pistol: 0xcccccc, shotgun: 0xcc8833, rifle: 0x33aaff };
  const col = colors[type] || 0xffffff;
  const crate = new THREE.Mesh(
    new THREE.BoxGeometry(0.7, 0.5, 0.7),
    makeMat(col, { rough: 0.4, metal: 0.4,
      extra: { emissive: new THREE.Color(col), emissiveIntensity: 0.7 } })
  );
  crate.position.y = 0.6;
  const gun = createWeaponMesh(type);
  gun.scale.setScalar(2.0);
  gun.position.y = 1.15;
  // glowing beacon beam so pickups are visible from far away
  const beam = new THREE.Mesh(
    new THREE.CylinderGeometry(0.25, 0.25, 12, 8, 1, true),
    new THREE.MeshBasicMaterial({
      color: col, transparent: true, opacity: 0.18,
      side: THREE.DoubleSide, depthWrite: false,
    })
  );
  beam.position.y = 6;
  g.add(crate, gun, beam);
  g.userData.type = type;
  return g;
}

// ---------- Hitscan ----------
// origin: camera position, dir: normalized direction
// targets: array of {pos: Vector3 (center), radius, ref}
// returns {point: Vector3, target} of closest hit within range, or null
export function hitscan(origin, dir, targets, range) {
  let bestT = range, bestTarget = null, bestPoint = null;
  const tmp = new THREE.Vector3();
  for (const tg of targets) {
    // ray-sphere test
    tmp.subVectors(tg.pos, origin);
    const tca = tmp.dot(dir);
    if (tca < 0 || tca > bestT) continue;
    const d2 = tmp.lengthSq() - tca * tca;
    const r = tg.radius;
    if (d2 > r * r) continue;
    const t = tca - Math.sqrt(r * r - d2);
    if (t > 0 && t < bestT) {
      bestT = t;
      bestTarget = tg;
      bestPoint = origin.clone().addScaledVector(dir, t);
    }
  }
  if (!bestPoint) {
    bestPoint = origin.clone().addScaledVector(dir, range);
  }
  return { point: bestPoint, target: bestTarget, dist: bestT };
}
