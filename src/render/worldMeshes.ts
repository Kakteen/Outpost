// World building: terrain plane, road tiles, OUTPOST core, spawn gates and
// themed scenery (trees / cacti / ice crystals / ruins).

import * as THREE from 'three';
import type { GameEngine } from '../engine/GameEngine';
import type { Theme } from '../engine/types';
import { preparePath, distToPathSq, makeRng } from '../engine/geometry';
import { mat, glowMat, geo } from './materials';

interface ThemeStyle {
  ground: number;
  road: number;
  accent: number;
}

const THEME_STYLES: Record<Theme, ThemeStyle> = {
  forest: { ground: 0x4a7a3a, road: 0x8a7a5a, accent: 0xf5a740 },
  desert: { ground: 0xd8c088, road: 0xc0a868, accent: 0xf0c050 },
  frozen: { ground: 0xd8e8f0, road: 0xb0d0e8, accent: 0x9fe8f8 },
  volcanic: { ground: 0x3a2a26, road: 0x584840, accent: 0xf07030 },
};

function mesh(g: THREE.BufferGeometry, material: THREE.Material, x = 0, y = 0, z = 0): THREE.Mesh {
  const m = new THREE.Mesh(g, material);
  m.position.set(x, y, z);
  return m;
}

/** B6: one instanced draw call per (geometry, material) pair among all scenery
 * props. Matrices bake each prop's full transform, so visuals are identical to
 * the old one-mesh-per-prop layout. */
interface PropBucket {
  geometry: THREE.BufferGeometry;
  material: THREE.Material;
  matrices: THREE.Matrix4[];
}

export function buildWorld(engine: GameEngine): THREE.Group {
  const map = engine.map;
  const style = THEME_STYLES[map.theme];
  const worldW = map.gridW * map.cellSize;
  const worldH = map.gridH * map.cellSize;
  const group = new THREE.Group();

  // Ground plane.
  const ground = new THREE.Mesh(
    geo(`ground-${worldW}x${worldH}`, () => new THREE.PlaneGeometry(worldW, worldH)),
    new THREE.MeshLambertMaterial({ color: style.ground }),
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.set(worldW / 2, 0, worldH / 2);
  ground.receiveShadow = true;
  group.add(ground);

  // Road cells (same rule as the engine's placement blocking).
  const paths = map.paths.map((p) => preparePath(p));
  const roadCells: number[] = [];
  for (let gz = 0; gz < map.gridH; gz++) {
    for (let gx = 0; gx < map.gridW; gx++) {
      const cx = (gx + 0.5) * map.cellSize;
      const cz = (gz + 0.5) * map.cellSize;
      let onRoad = false;
      for (const path of paths) {
        if (distToPathSq(path, cx, cz) < 3.2 * 3.2) {
          onRoad = true;
          break;
        }
      }
      if (onRoad) roadCells.push(gz * map.gridW + gx);
    }
  }

  // Road tiles via InstancedMesh.
  const tileGeo = geo(`roadtile-${map.cellSize}`, () => new THREE.BoxGeometry(map.cellSize * 0.96, 0.12, map.cellSize * 0.96));
  const tiles = new THREE.InstancedMesh(tileGeo, new THREE.MeshLambertMaterial({ color: style.road }), roadCells.length);
  const m4 = new THREE.Matrix4();
  roadCells.forEach((key, i) => {
    const gx = key % map.gridW;
    const gz = Math.floor(key / map.gridW);
    m4.makeTranslation((gx + 0.5) * map.cellSize, 0.06, (gz + 0.5) * map.cellSize);
    tiles.setMatrixAt(i, m4);
  });
  tiles.instanceMatrix.needsUpdate = true;
  group.add(tiles);

  // Spawn gates at each path start.
  for (const path of paths) {
    const start = path.waypoints[0];
    const gate = new THREE.Group();
    gate.add(mesh(geo('gateL', () => new THREE.CylinderGeometry(0.25, 0.35, 2.4, 6)), mat(0x2a2a30), -1.2, 1.2));
    gate.add(mesh(geo('gateR', () => new THREE.CylinderGeometry(0.25, 0.35, 2.4, 6)), mat(0x2a2a30), 1.2, 1.2));
    const lintel = mesh(geo('gateTop', () => new THREE.BoxGeometry(3.2, 0.4, 0.6)), mat(0x3a3a44), 0, 2.6);
    gate.add(lintel);
    const glow = mesh(geo('gateGlow', () => new THREE.SphereGeometry(0.3, 8, 6)), glowMat(style.accent), 0, 1.6);
    gate.add(glow);
    gate.position.set(start.x, 0, start.z);
    group.add(gate);
  }

  // Hero spot markers (glowing rings where heroes can be deployed).
  for (const spot of map.heroSpots) {
    const marker = new THREE.Group();
    const ring = mesh(geo('spotRing', () => new THREE.TorusGeometry(1.4, 0.1, 6, 20)), glowMat(style.accent), 0, 0.1);
    ring.rotation.x = Math.PI / 2;
    marker.add(ring);
    const post = mesh(geo('spotPost', () => new THREE.CylinderGeometry(0.12, 0.18, 0.8, 5)), mat(0x2a3040), 0, 0.4);
    marker.add(post);
    marker.position.set(spot.pos.x, 0, spot.pos.z);
    group.add(marker);
  }

  // OUTPOST core at the shared path end.
  const end = paths[0].waypoints[paths[0].waypoints.length - 1];
  const core = new THREE.Group();
  core.add(mesh(geo('corePlat', () => new THREE.CylinderGeometry(2.6, 3.0, 0.5, 10)), mat(0x2a3040), 0, 0.25));
  core.add(mesh(geo('coreMast', () => new THREE.CylinderGeometry(0.7, 1.2, 2.6, 8)), mat(0x3a4a60), 0, 1.8));
  core.add(mesh(geo('coreRoof', () => new THREE.ConeGeometry(1.5, 1.2, 8)), mat(0x2a3040), 0, 3.6));
  const crystal = mesh(geo('coreCrystal', () => new THREE.IcosahedronGeometry(0.6, 1)), glowMat(style.accent), 0, 4.6);
  core.add(crystal);
  const halo = mesh(geo('coreHalo', () => new THREE.TorusGeometry(1.8, 0.08, 6, 20)), glowMat(style.accent), 0, 1.0);
  halo.rotation.x = Math.PI / 2;
  core.add(halo);
  core.position.set(end.x, 0, end.z);
  group.add(core);

  // Scenery dressing (seeded, avoiding roads and the core). B6: props are
  // built exactly as before, then flattened into per-(geometry, material)
  // InstancedMesh buckets — pixel-identical visuals, but draw calls drop from
  // ~3 per prop to one per bucket per theme.
  const seed = map.id.split('').reduce((acc, ch) => acc * 31 + ch.charCodeAt(0), 7);
  const rng = makeRng(seed >>> 0);

  const buckets = new Map<string, PropBucket>();
  const worldMat = new THREE.Matrix4();

  let placed = 0;
  const maxProps = 110;
  for (let gz = 0; gz < map.gridH && placed < maxProps; gz++) {
    for (let gx = 0; gx < map.gridW && placed < maxProps; gx++) {
      const cx = (gx + 0.5) * map.cellSize;
      const cz = (gz + 0.5) * map.cellSize;
      let nearPath = false;
      for (const path of paths) {
        if (distToPathSq(path, cx, cz) < 5.5 * 5.5) {
          nearPath = true;
          break;
        }
      }
      const dCore = Math.hypot(cx - end.x, cz - end.z);
      if (nearPath || dCore < 6) continue;
      if (rng() > 0.14) continue;
      const prop = buildProp(map.theme, rng, style);
      prop.position.set(cx + (rng() - 0.5) * 2, 0, cz + (rng() - 0.5) * 2);
      prop.rotation.y = rng() * Math.PI * 2;
      const s = 0.7 + rng() * 0.6;
      prop.scale.setScalar(s);
      // Bake the prop's transform into every child mesh's matrix.
      prop.updateMatrix();
      for (const child of prop.children) {
        if (!(child instanceof THREE.Mesh)) continue;
        child.updateMatrix();
        worldMat.multiplyMatrices(prop.matrix, child.matrix);
        const key = `${child.geometry.uuid}|${child.material.uuid}`;
        let bucket = buckets.get(key);
        if (!bucket) {
          bucket = { geometry: child.geometry, material: child.material, matrices: [] };
          buckets.set(key, bucket);
        }
        bucket.matrices.push(worldMat.clone());
      }
      placed++;
    }
  }

  for (const bucket of buckets.values()) {
    const inst = new THREE.InstancedMesh(bucket.geometry, bucket.material, bucket.matrices.length);
    bucket.matrices.forEach((m, i) => inst.setMatrixAt(i, m));
    inst.instanceMatrix.needsUpdate = true;
    // Fold instance transforms into the bounding sphere so frustum culling
    // stays correct (the default sphere only covers the base geometry).
    inst.computeBoundingSphere();
    group.add(inst);
  }

  return group;
}

function buildProp(theme: Theme, rng: () => number, style: ThemeStyle): THREE.Group {
  const g = new THREE.Group();
  if (theme === 'forest') {
    const trunk = mesh(geo('trunk', () => new THREE.CylinderGeometry(0.14, 0.2, 1.1, 5)), mat(0x6a4a2c), 0, 0.55);
    const canopy1 = mesh(geo('canopy1', () => new THREE.ConeGeometry(0.85, 1.5, 6)), mat(0x3a6a30), 0, 1.7);
    const canopy2 = mesh(geo('canopy2', () => new THREE.ConeGeometry(0.6, 1.1, 6)), mat(0x4a8a40), 0, 2.5);
    g.add(trunk);
    g.add(canopy1);
    g.add(canopy2);
    if (rng() > 0.7) {
      const rock = mesh(geo('rock', () => new THREE.DodecahedronGeometry(0.4, 0)), mat(0x8a8a90), 0.6, 0.2);
      g.add(rock);
    }
  } else if (theme === 'desert') {
    if (rng() > 0.5) {
      const cactus = mesh(geo('cactus', () => new THREE.CylinderGeometry(0.22, 0.28, 1.4, 6)), mat(0x5a8a4a), 0, 0.7);
      const arm = mesh(geo('carm', () => new THREE.CylinderGeometry(0.12, 0.16, 0.7, 5)), mat(0x5a8a4a), 0.35, 0.9);
      arm.rotation.z = -0.6;
      g.add(cactus);
      g.add(arm);
    } else {
      const rock = mesh(geo('drock', () => new THREE.DodecahedronGeometry(0.5, 0)), mat(0xb09878), 0, 0.25);
      rock.scale.y = 0.6;
      g.add(rock);
    }
    if (rng() > 0.8) {
      const bone = mesh(geo('bone', () => new THREE.ConeGeometry(0.1, 0.8, 4)), mat(0xe8e0d0), -0.5, 0.3);
      bone.rotation.z = 1.2;
      g.add(bone);
    }
  } else if (theme === 'frozen') {
    const spike = mesh(geo('ice1', () => new THREE.ConeGeometry(0.3, 1.3, 4)), glowMat(0xbcf4fc), 0, 0.65);
    const spike2 = mesh(geo('ice2', () => new THREE.ConeGeometry(0.22, 0.9, 4)), glowMat(0x9fe8f8), 0.4, 0.45, 0.2);
    g.add(spike);
    g.add(spike2);
    if (rng() > 0.6) {
      const crystal = mesh(geo('icec', () => new THREE.OctahedronGeometry(0.4, 0)), glowMat(0xd8f8fc), -0.4, 0.3);
      g.add(crystal);
    }
  } else {
    // volcanic: ruined pillars and ember rocks
    const pillarH = 0.8 + rng() * 1.6;
    const pillar = mesh(geo('pillar', () => new THREE.CylinderGeometry(0.3, 0.38, pillarH, 6)), mat(0x6a5a52), 0, pillarH / 2);
    pillar.rotation.z = (rng() - 0.5) * 0.3;
    g.add(pillar);
    const ember = mesh(geo('ember', () => new THREE.SphereGeometry(0.3, 8, 6)), glowMat(style.accent), 0.5, 0.15);
    ember.scale.y = 0.5;
    g.add(ember);
    if (rng() > 0.7) {
      const rubble = mesh(geo('rubble', () => new THREE.DodecahedronGeometry(0.35, 0)), mat(0x5a4a42), -0.4, 0.15);
      g.add(rubble);
    }
  }
  return g;
}