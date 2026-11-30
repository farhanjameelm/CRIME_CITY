import * as THREE from 'three';
import { makeMat, rand, randInt, pick, clamp } from './utils.js';

// City layout constants
export const BLOCK = 44;          // block size (building area)
export const ROAD = 16;           // road width
export const PITCH = BLOCK + ROAD; // distance between road centerlines
export const GRID = 9;            // blocks per side -> roads at -4..4 indices
export const HALF = (GRID * PITCH) / 2; // ~270
export const WATER_Z = HALF + 30; // sea starts beyond beach

// Road centerline positions
export function roadPos(i) { return (i - (GRID - 1) / 2) * PITCH; }

export function districtAt(x, z) {
  // returns district name for flavor/atmosphere
  const cx = x / HALF, cz = z / HALF;
  if (z > HALF * 0.55) return 'slums';
  if (z < -HALF * 0.55 && Math.abs(x) < HALF * 0.5) return 'wealthy';
  if (x > HALF * 0.5) return 'industrial';
  if (Math.hypot(cx, cz) < 0.45) return 'downtown';
  if (z > HALF * 0.2) return 'market';
  return 'residential';
}

export function buildCity(scene) {
  const colliders = [];
  const cityGroup = new THREE.Group();
  scene.add(cityGroup);

  // ---------- Ground ----------
  const groundSize = HALF * 2 + 200;
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(groundSize, groundSize),
    makeMat(0x3a4a3a, { rough: 0.95 })
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.05;
  ground.receiveShadow = true;
  cityGroup.add(ground);

  // Beach + sea (south edge, +z)
  const beach = new THREE.Mesh(
    new THREE.PlaneGeometry(groundSize, 60),
    makeMat(0xc2b280, { rough: 1 })
  );
  beach.rotation.x = -Math.PI / 2;
  beach.position.set(0, 0.0, HALF + 30 + 30);
  cityGroup.add(beach);

  const sea = new THREE.Mesh(
    new THREE.PlaneGeometry(groundSize * 2, 400),
    new THREE.MeshStandardMaterial({
      color: 0x1a4a6a, roughness: 0.15, metalness: 0.6,
      transparent: true, opacity: 0.92,
    })
  );
  sea.rotation.x = -Math.PI / 2;
  sea.position.set(0, -0.4, HALF + 30 + 230);
  cityGroup.add(sea);

  // ---------- Roads ----------
  const roadMat = makeMat(0x2c2c30, { rough: 0.9 });
  const lineMat = makeMat(0xd8d8c8, { rough: 0.8 });
  const roadGeos = [];
  const dashGeos = [];

  for (let i = 0; i < GRID; i++) {
    const p = roadPos(i);
    // horizontal road (along x)
    roadGeos.push({ x: 0, z: p, w: HALF * 2 + ROAD, d: ROAD });
    // vertical road (along z)
    roadGeos.push({ x: p, z: 0, w: ROAD, d: HALF * 2 + ROAD });
    // lane dashes
    for (let t = -HALF; t <= HALF; t += 8) {
      dashGeos.push({ x: t, z: p, rot: 0 });
      dashGeos.push({ x: p, z: t, rot: Math.PI / 2 });
    }
  }

  const roadMesh = new THREE.InstancedMesh(
    new THREE.BoxGeometry(1, 0.12, 1), roadMat, roadGeos.length);
  const m4 = new THREE.Matrix4();
  roadGeos.forEach((r, i) => {
    m4.makeScale(r.w, 1, r.d);
    m4.setPosition(r.x, 0.06, r.z);
    roadMesh.setMatrixAt(i, m4);
  });
  roadMesh.receiveShadow = true;
  cityGroup.add(roadMesh);

  const dashMesh = new THREE.InstancedMesh(
    new THREE.BoxGeometry(2.2, 0.02, 0.25), lineMat, dashGeos.length);
  dashGeos.forEach((d, i) => {
    m4.makeRotationY(d.rot);
    m4.scale(new THREE.Vector3(1, 1, 1));
    m4.setPosition(d.x, 0.09, d.z);
    dashMesh.setMatrixAt(i, m4);
  });
  cityGroup.add(dashMesh);

  // ---------- Buildings ----------
  const boxGeo = new THREE.BoxGeometry(1, 1, 1);
  const buildingData = []; // for minimap

  const paletteDowntown = [0x8a8f98, 0x6a7078, 0x9aa0a8, 0x7a6a5a, 0x5a6a7a];
  const paletteRes = [0xb08a5a, 0xa07850, 0xc09a6a, 0x9a7a4a, 0x8a6a5a];
  const paletteWealthy = [0xe8e0d0, 0xd8cfc0, 0xf0e8d8, 0xcfd8dc];
  const paletteInd = [0x7a5a4a, 0x6a5a4a, 0x8a6a5a, 0x5a6a6a];
  const paletteSlum = [0x8a7a5a, 0x9a8a6a, 0x7a6a5a, 0xa89878];

  const windowsMat = new THREE.MeshBasicMaterial({ color: 0x334455 });

  function addBuilding(x, z, w, h, d, color, district) {
    const mat = makeMat(color, { rough: district === 'downtown' ? 0.4 : 0.85, metal: district === 'downtown' ? 0.5 : 0.05 });
    const mesh = new THREE.Mesh(boxGeo, mat);
    mesh.scale.set(w, h, d);
    mesh.position.set(x, h / 2, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    cityGroup.add(mesh);
    colliders.push({ minX: x - w / 2, maxX: x + w / 2, minZ: z - d / 2, maxZ: z + d / 2 });
    buildingData.push({ x, z, w, d, district });

    // windows for tall buildings (emissive at night handled via material swap — keep simple: dark glass strip)
    if (h > 15) {
      const winMat = new THREE.MeshBasicMaterial({ color: 0x2a3a4a });
      const win = new THREE.Mesh(new THREE.BoxGeometry(w * 0.96, h * 0.8, d * 0.96), winMat);
      // actually windows should be on surface; use slightly larger transparent shell instead
      win.visible = false;
      cityGroup.add(win);
      // window grid texture approach: add emissive planes on 4 faces
      const winTex = makeWindowTexture();
      const faceMat = new THREE.MeshBasicMaterial({ map: winTex, transparent: true, opacity: 0.85 });
      const faceGeo = new THREE.PlaneGeometry(w * 0.98, h * 0.85);
      for (let f = 0; f < 4; f++) {
        const face = new THREE.Mesh(faceGeo, faceMat);
        const ang = f * Math.PI / 2;
        face.position.set(x + Math.sin(ang) * (w / 2 + 0.06), h * 0.5, z + Math.cos(ang) * (d / 2 + 0.06));
        face.rotation.y = ang;
        cityGroup.add(face);
      }
    }
    return mesh;
  }

  let _winTex = null;
  function makeWindowTexture() {
    if (_winTex) return _winTex;
    const c = document.createElement('canvas');
    c.width = 64; c.height = 128;
    const ctx = c.getContext('2d');
    ctx.fillStyle = 'rgba(0,0,0,0)'; ctx.fillRect(0, 0, 64, 128);
    for (let y = 4; y < 124; y += 10) {
      for (let x = 4; x < 60; x += 10) {
        ctx.fillStyle = Math.random() < 0.4 ? '#ffd98a' : '#1a2632';
        ctx.fillRect(x, y, 6, 6);
      }
    }
    _winTex = new THREE.CanvasTexture(c);
    return _winTex;
  }

  // Fill each block with buildings based on district
  for (let bx = 0; bx < GRID; bx++) {
    for (let bz = 0; bz < GRID; bz++) {
      const cx = roadPos(bx), cz = roadPos(bz);
      const district = districtAt(cx, cz);
      const inner = BLOCK - 8; // margin inside block

      if (district === 'downtown') {
        // cluster of skyscrapers
        const n = randInt(2, 4);
        for (let i = 0; i < n; i++) {
          const w = rand(10, 18), d = rand(10, 18);
          const h = rand(35, 110);
          const ox = rand(-inner / 3, inner / 3), oz = rand(-inner / 3, inner / 3);
          addBuilding(cx + ox, cz + oz, w, h, d, pick(paletteDowntown), district);
        }
      } else if (district === 'wealthy') {
        // villas + a couple mid-rises
        const n = randInt(3, 5);
        for (let i = 0; i < n; i++) {
          const w = rand(8, 14), d = rand(8, 14);
          const h = rand(5, 12);
          const ox = rand(-inner / 2.2, inner / 2.2), oz = rand(-inner / 2.2, inner / 2.2);
          addBuilding(cx + ox, cz + oz, w, h, d, pick(paletteWealthy), district);
        }
      } else if (district === 'industrial') {
        // big low warehouses + chimneys
        const n = randInt(2, 3);
        for (let i = 0; i < n; i++) {
          const w = rand(16, 26), d = rand(14, 22);
          const h = rand(6, 14);
          const ox = rand(-inner / 3, inner / 3), oz = rand(-inner / 3, inner / 3);
          addBuilding(cx + ox, cz + oz, w, h, d, pick(paletteInd), district);
        }
        // chimney
        const ch = new THREE.Mesh(boxGeo, makeMat(0x6a4a3a));
        ch.scale.set(3, rand(18, 30), 3);
        ch.position.set(cx + rand(-10, 10), ch.scale.y / 2, cz + rand(-10, 10));
        cityGroup.add(ch);
        colliders.push({ minX: ch.position.x - 1.5, maxX: ch.position.x + 1.5, minZ: ch.position.z - 1.5, maxZ: ch.position.z + 1.5 });
      } else if (district === 'slums') {
        // dense small shanties
        const n = randInt(8, 14);
        for (let i = 0; i < n; i++) {
          const w = rand(4, 8), d = rand(4, 8);
          const h = rand(2.5, 5);
          const ox = rand(-inner / 2, inner / 2), oz = rand(-inner / 2, inner / 2);
          addBuilding(cx + ox, cz + oz, w, h, d, pick(paletteSlum), district);
        }
      } else {
        // residential / market: mid-rise apartments
        const n = randInt(3, 6);
        for (let i = 0; i < n; i++) {
          const w = rand(8, 14), d = rand(8, 14);
          const h = district === 'market' ? rand(8, 22) : rand(6, 18);
          const ox = rand(-inner / 2.2, inner / 2.2), oz = rand(-inner / 2.2, inner / 2.2);
          addBuilding(cx + ox, cz + oz, w, h, d, pick(district === 'market' ? paletteDowntown : paletteRes), district);
        }
      }
    }
  }

  // ---------- Street props: trees, lamps, stalls ----------
  const trunkGeo = new THREE.CylinderGeometry(0.15, 0.2, 2.2, 6);
  const leafGeo = new THREE.ConeGeometry(1.4, 3.2, 7);
  const trunkMat = makeMat(0x5a4028);
  const leafMat = makeMat(0x2d6a2d, { rough: 1 });
  const treeSpots = [];
  for (let i = 0; i < GRID; i++) {
    for (let t = -HALF + 10; t < HALF; t += 22) {
      treeSpots.push([roadPos(i) + ROAD / 2 + 2, t], [t, roadPos(i) + ROAD / 2 + 2]);
    }
  }
  const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, treeSpots.length);
  const leaves = new THREE.InstancedMesh(leafGeo, leafMat, treeSpots.length);
  treeSpots.forEach(([x, z], i) => {
    const s = rand(0.8, 1.4);
    m4.makeScale(s, s, s);
    m4.setPosition(x, 1.1 * s, z);
    trunks.setMatrixAt(i, m4);
    m4.setPosition(x, (2.2 + 1.6) * s, z);
    leaves.setMatrixAt(i, m4);
  });
  trunks.castShadow = leaves.castShadow = true;
  cityGroup.add(trunks, leaves);

  // Lamps along roads
  const lampGeo = new THREE.CylinderGeometry(0.06, 0.08, 4.5, 6);
  const lampMat = makeMat(0x333333, { metal: 0.7, rough: 0.4 });
  const lampHeadGeo = new THREE.SphereGeometry(0.18, 8, 6);
  const lampHeadMat = new THREE.MeshBasicMaterial({ color: 0xffdd88 });
  const lampSpots = [];
  for (let i = 0; i < GRID; i++) {
    for (let t = -HALF + 15; t < HALF; t += 30) {
      lampSpots.push([roadPos(i) - ROAD / 2 - 1, t], [t, roadPos(i) - ROAD / 2 - 1]);
    }
  }
  const lamps = new THREE.InstancedMesh(lampGeo, lampMat, lampSpots.length);
  const lampHeads = new THREE.InstancedMesh(lampHeadGeo, lampHeadMat, lampSpots.length);
  lampSpots.forEach(([x, z], i) => {
    m4.identity(); m4.setPosition(x, 2.25, z);
    lamps.setMatrixAt(i, m4);
    m4.setPosition(x, 4.55, z);
    lampHeads.setMatrixAt(i, m4);
  });
  cityGroup.add(lamps, lampHeads);

  // ---------- Market stalls (in market district) ----------
  const stallColors = [0xcc3333, 0x33aa55, 0x3355cc, 0xccaa33, 0x9933cc];
  for (let i = 0; i < 30; i++) {
    const bx = randInt(0, GRID - 1), bz = randInt(0, GRID - 1);
    const cx = roadPos(bx), cz = roadPos(bz);
    if (districtAt(cx, cz) !== 'market') continue;
    const x = cx + rand(-15, 15), z = cz + rand(-15, 15);
    const stall = new THREE.Mesh(boxGeo, makeMat(pick(stallColors), { rough: 0.9 }));
    stall.scale.set(rand(2, 3.5), rand(1.5, 2.5), rand(2, 3));
    stall.position.set(x, stall.scale.y / 2, z);
    cityGroup.add(stall);
    colliders.push({ minX: x - stall.scale.x / 2, maxX: x + stall.scale.x / 2, minZ: z - stall.scale.z / 2, maxZ: z + stall.scale.z / 2 });
  }

  // ---------- Police station, hospital, airport-ish ----------
  // Police station in west residential
  const psX = roadPos(0) - PITCH, psZ = roadPos(0) - PITCH;
  addBuilding(psX, psZ, 20, 10, 16, 0x3a5a8a, 'public');
  // Hospital in east
  const hX = roadPos(GRID - 1) + PITCH, hZ = roadPos(1);
  addBuilding(hX, hZ, 24, 14, 18, 0xd8d8d8, 'public');

  // ---------- World bounds ----------
  const bound = HALF + ROAD / 2;
  colliders.push(
    { minX: -bound - 50, maxX: bound + 50, minZ: WATER_Z - 2, maxZ: WATER_Z + 2 }, // sea wall
    { minX: -bound - 100, maxX: -bound, minZ: -bound - 100, maxZ: bound + 100 },   // west
    { minX: bound, maxX: bound + 100, minZ: -bound - 100, maxZ: bound + 100 },    // east
    { minX: -bound - 100, maxX: bound + 100, minZ: -bound - 100, maxZ: -bound },   // north
  );

  // ---------- Road graph for traffic ----------
  // Nodes at every intersection; edges along roads
  const nodes = [];
  const nodeIndex = {};
  for (let i = 0; i < GRID; i++) {
    for (let j = 0; j < GRID; j++) {
      const key = `${i},${j}`;
      nodeIndex[key] = nodes.length;
      nodes.push({ x: roadPos(i), z: roadPos(j), i, j });
    }
  }
  const edges = [];
  for (let i = 0; i < GRID; i++) {
    for (let j = 0; j < GRID; j++) {
      if (i + 1 < GRID) edges.push([nodeIndex[`${i},${j}`], nodeIndex[`${i + 1},${j}`]]);
      if (j + 1 < GRID) edges.push([nodeIndex[`${i},${j}`], nodeIndex[`${i},${j + 1}`]]);
    }
  }

  return {
    group: cityGroup,
    colliders,
    buildings: buildingData,
    nodes, edges, nodeIndex,
    roadPos,
    HALF, WATER_Z, PITCH, GRID, ROAD, BLOCK,
    districtAt,
  };
}
