import * as THREE from 'three';

// ---------- Math helpers ----------
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const rand = (a, b) => a + Math.random() * (b - a);
export const randInt = (a, b) => Math.floor(rand(a, b + 1));
export const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
export const dist2d = (ax, az, bx, bz) => Math.hypot(ax - bx, az - bz);

// ---------- Collision: circle vs AABB list ----------
// colliders: [{minX,maxX,minZ,maxZ}]
export function collideCircle(pos, radius, colliders) {
  for (const c of colliders) {
    const nx = clamp(pos.x, c.minX, c.maxX);
    const nz = clamp(pos.z, c.minZ, c.maxZ);
    const dx = pos.x - nx, dz = pos.z - nz;
    const d2 = dx * dx + dz * dz;
    if (d2 < radius * radius) {
      if (d2 > 1e-6) {
        const d = Math.sqrt(d2);
        pos.x = nx + (dx / d) * radius;
        pos.z = nz + (dz / d) * radius;
      } else {
        // center inside box: push out along smallest penetration axis
        const px = Math.min(pos.x - c.minX + radius, c.maxX - pos.x + radius);
        const pz = Math.min(pos.z - c.minZ + radius, c.maxZ - pos.z + radius);
        if (px < pz) pos.x = (pos.x - c.minX < c.maxX - pos.x) ? c.minX - radius : c.maxX + radius;
        else pos.z = (pos.z - c.minZ < c.maxZ - pos.z) ? c.minZ - radius : c.maxZ + radius;
      }
    }
  }
}

// ---------- Materials ----------
export function makeMat(color, opts = {}) {
  return new THREE.MeshStandardMaterial({
    color, roughness: opts.rough ?? 0.85, metalness: opts.metal ?? 0.05,
    ...opts.extra,
  });
}

// ---------- Simple humanoid character built from primitives ----------
export function createHumanoid({ skin = 0xc98d64, shirt = 0x2e6da4, pants = 0x333344, scale = 1 } = {}) {
  const g = new THREE.Group();
  const mSkin = makeMat(skin, { rough: 0.7 });
  const mShirt = makeMat(shirt);
  const mPants = makeMat(pants);

  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.7, 0.3), mShirt);
  torso.position.y = 1.15;
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.34, 0.32), mSkin);
  head.position.y = 1.72;
  // hair
  const hair = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.12, 0.34), makeMat(0x1a1a1a));
  hair.position.y = 1.93;

  const mkLimb = (w, len, mat, x, y) => {
    const pivot = new THREE.Group();
    pivot.position.set(x, y, 0);
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, len, w), mat);
    m.position.y = -len / 2;
    pivot.add(m);
    g.add(pivot);
    return pivot;
  };
  const armL = mkLimb(0.16, 0.62, mShirt, -0.36, 1.45);
  const armR = mkLimb(0.16, 0.62, mShirt, 0.36, 1.45);
  const legL = mkLimb(0.2, 0.85, mPants, -0.15, 0.85);
  const legR = mkLimb(0.2, 0.85, mPants, 0.15, 0.85);

  // hands/feet skin
  const handL = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.14, 0.14), mSkin);
  handL.position.y = -0.68; armL.add(handL);
  const handR = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.14, 0.14), mSkin);
  handR.position.y = -0.68; armR.add(handR);

  g.add(torso, head, hair);
  g.scale.setScalar(scale);
  g.userData = { torso, head, armL, armR, legL, legR };
  return g;
}

// ---------- Simple car mesh ----------
export function createCarMesh(color, { taxi = false, police = false } = {}) {
  const g = new THREE.Group();
  const mBody = makeMat(color, { rough: 0.35, metal: 0.6 });
  const mGlass = makeMat(0x223344, { rough: 0.1, metal: 0.8 });
  const mDark = makeMat(0x1a1a1a, { rough: 0.9 });

  const body = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.55, 4.2), mBody);
  body.position.y = 0.55;
  const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.5, 2.0), mGlass);
  cabin.position.set(0, 1.05, -0.2);
  const bumperF = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.25, 0.3), mDark);
  bumperF.position.set(0, 0.35, 2.15);
  const bumperR = bumperF.clone(); bumperR.position.z = -2.15;

  g.add(body, cabin, bumperF, bumperR);

  // wheels
  const wheelGeo = new THREE.CylinderGeometry(0.35, 0.35, 0.25, 12);
  wheelGeo.rotateZ(Math.PI / 2);
  const wheels = [];
  for (const [x, z] of [[-0.95, 1.35], [0.95, 1.35], [-0.95, -1.35], [0.95, -1.35]]) {
    const w = new THREE.Mesh(wheelGeo, mDark);
    w.position.set(x, 0.35, z);
    g.add(w); wheels.push(w);
  }

  // headlights
  const hl = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.12, 0.05),
    new THREE.MeshBasicMaterial({ color: 0xffffcc }));
  hl.position.set(-0.6, 0.6, 2.11); g.add(hl);
  const hl2 = hl.clone(); hl2.position.x = 0.6; g.add(hl2);

  if (taxi) {
    const sign = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.18, 0.3),
      new THREE.MeshBasicMaterial({ color: 0xffee00 }));
    sign.position.set(0, 1.4, -0.2); g.add(sign);
  }
  if (police) {
    const bar = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.12, 0.3), mDark);
    bar.position.set(0, 1.38, -0.2); g.add(bar);
    const red = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.1, 0.28),
      new THREE.MeshBasicMaterial({ color: 0xff2222 }));
    red.position.set(-0.3, 1.46, -0.2); g.add(red);
    const blue = red.clone();
    blue.material = new THREE.MeshBasicMaterial({ color: 0x2244ff });
    blue.position.x = 0.3; g.add(blue);
    g.userData.lightbar = { red, blue, t: 0 };
  }

  g.userData.wheels = wheels;
  return g;
}
