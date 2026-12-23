// Procedural stylized tower meshes. Composed from tapered cylinders, cones,
// tori and emissive orbs — never plain cubes/spheres alone.

import * as THREE from 'three';
import { mat, glowMat, geo } from './materials';
import { TOWER_DEFS } from '../engine/towers';

function mesh(g: THREE.BufferGeometry, material: THREE.Material, x = 0, y = 0, z = 0): THREE.Mesh {
  const m = new THREE.Mesh(g, material);
  m.position.set(x, y, z);
  return m;
}

function platform(radius: number, color: number): THREE.Mesh {
  return mesh(geo(`plat-${radius}`, () => new THREE.CylinderGeometry(radius, radius * 1.15, 0.35, 8)), mat(color), 0, 0.175);
}

function taperedMast(rTop: number, rBottom: number, height: number, color: number, y = 0.35): THREE.Mesh {
  return mesh(
    geo(`mast-${rTop}-${rBottom}-${height}`, () => new THREE.CylinderGeometry(rTop, rBottom, height, 6)),
    mat(color),
    0,
    y + height / 2,
  );
}

function coneRoof(radius: number, height: number, color: number, y: number): THREE.Mesh {
  return mesh(geo(`cone-${radius}-${height}`, () => new THREE.ConeGeometry(radius, height, 6)), mat(color), 0, y);
}

function orb(radius: number, color: number, y: number): THREE.Mesh {
  return mesh(geo(`orb-${radius}`, () => new THREE.IcosahedronGeometry(radius, 1)), glowMat(color), 0, y);
}

function ring(radius: number, tube: number, color: number, y: number): THREE.Mesh {
  const m = mesh(geo(`ring-${radius}-${tube}`, () => new THREE.TorusGeometry(radius, tube, 6, 16)), glowMat(color), 0, y);
  m.rotation.x = Math.PI / 2;
  return m;
}

export function buildTowerMesh(defId: string, branchId: string | null): THREE.Group {
  const def = TOWER_DEFS[defId];
  const g = new THREE.Group();
  const accent = branchId ? def.branches.find((b) => b.id === branchId)?.meshAccent ?? null : null;

  switch (defId) {
    case 'archer': {
      g.add(platform(1.0, 0x8a6f3c));
      g.add(taperedMast(0.45, 0.65, 1.8, 0xc9a227));
      g.add(coneRoof(0.75, 0.9, 0x7a5a20, 2.6));
      g.add(mesh(geo('finial', () => new THREE.SphereGeometry(0.14, 8, 6)), glowMat(0xf5d76e), 0, 3.15));
      if (accent === 'scope') {
        g.add(mesh(geo('scopeL', () => new THREE.CylinderGeometry(0.1, 0.14, 0.7, 6)), glowMat(0xd4e8f0), 0.55, 2.2, 0));
      } else if (accent === 'quiver') {
        g.add(mesh(geo('quiver', () => new THREE.CylinderGeometry(0.16, 0.2, 0.8, 6)), mat(0x5a4a28), -0.55, 0.9, 0));
        g.add(mesh(geo('qarrow', () => new THREE.ConeGeometry(0.06, 0.5, 4)), glowMat(0xf5d76e), -0.55, 1.5, 0));
      }
      break;
    }
    case 'cannon': {
      g.add(platform(1.2, 0x3c434c));
      g.add(taperedMast(0.55, 0.8, 1.0, 0x5a6773));
      const barrel = mesh(geo('barrel', () => new THREE.CylinderGeometry(0.28, 0.36, 1.5, 8)), mat(0x2e343c), 0, 1.5, 0.55);
      barrel.rotation.x = Math.PI / 2.6;
      g.add(barrel);
      const muzzle = mesh(geo('muzzle', () => new THREE.TorusGeometry(0.3, 0.08, 6, 12)), glowMat(0xf0a050), 0, 1.95, 1.1);
      muzzle.rotation.x = Math.PI / 2.6;
      g.add(muzzle);
      if (accent === 'wide') {
        g.add(platform(1.5, 0x2e343c));
        const big = mesh(geo('bigbarrel', () => new THREE.CylinderGeometry(0.4, 0.55, 1.8, 8)), mat(0x2e343c), 0, 1.6, 0.6);
        big.rotation.x = Math.PI / 2.8;
        g.add(big);
      } else if (accent === 'flame') {
        g.add(orb(0.2, 0xf07030, 2.0));
        g.add(mesh(geo('shard', () => new THREE.ConeGeometry(0.1, 0.4, 4)), glowMat(0xf07030), 0.6, 1.2, 0.4));
      }
      break;
    }
    case 'mage': {
      g.add(platform(1.0, 0x4a3a80));
      g.add(taperedMast(0.35, 0.6, 2.2, 0x7a5fd0));
      const orbMesh = orb(0.4, accent === 'ember' ? 0xf07030 : accent === 'void' ? 0xd050f0 : 0x9a7ff0, 3.1);
      g.add(orbMesh);
      if (accent === 'void') g.add(ring(0.6, 0.05, 0xd050f0, 3.1));
      if (accent === 'ember') {
        const flame = mesh(geo('emberflame', () => new THREE.ConeGeometry(0.18, 0.5, 5)), glowMat(0xf07030), 0.5, 2.4, 0);
        g.add(flame);
      }
      break;
    }
    case 'frost': {
      g.add(platform(1.0, 0x3c6a80));
      const crystal = mesh(geo('crystal', () => new THREE.OctahedronGeometry(0.55, 0)), glowMat(0x9fe8f8), 0, 1.4);
      g.add(crystal);
      const shard1 = mesh(geo('shard1', () => new THREE.ConeGeometry(0.2, 0.9, 4)), glowMat(0x6fc3e8), 0.5, 0.9, 0.2);
      const shard2 = mesh(geo('shard2', () => new THREE.ConeGeometry(0.2, 0.7, 4)), glowMat(0x6fc3e8), -0.45, 0.8, -0.25);
      g.add(shard1);
      g.add(shard2);
      if (accent === 'prism') {
        const big = mesh(geo('bigprism', () => new THREE.OctahedronGeometry(0.8, 0)), glowMat(0xbcf4fc), 0, 1.8);
        g.add(big);
        g.add(ring(0.9, 0.04, 0x9fe8f8, 1.8));
      } else if (accent === 'glacial') {
        const mortar = mesh(geo('gmortar', () => new THREE.CylinderGeometry(0.3, 0.4, 1.0, 8)), mat(0x3c6a80), 0, 1.0, 0.5);
        mortar.rotation.x = Math.PI / 2.6;
        g.add(mortar);
      }
      break;
    }
    case 'storm': {
      g.add(platform(1.0, 0x2a5a66));
      g.add(taperedMast(0.25, 0.5, 2.4, 0x4fd0e8));
      const coils = accent === 'overload' ? 4 : 3;
      for (let i = 0; i < coils; i++) {
        g.add(ring(0.45 - i * 0.06, 0.06, 0x7fe8f8, 1.2 + i * 0.55));
      }
      const top = orb(0.3, 0x9ff4fc, 3.2);
      g.add(top);
      if (accent === 'beam') {
        const prism = mesh(geo('bprism', () => new THREE.CylinderGeometry(0.12, 0.3, 1.2, 4)), glowMat(0xd0f8fc), 0, 3.6);
        g.add(prism);
      }
      break;
    }
    case 'venom': {
      g.add(platform(1.0, 0x3a6630));
      const dome = mesh(geo('vdome', () => new THREE.SphereGeometry(0.6, 10, 8, 0, Math.PI * 2, 0, Math.PI / 2)), glowMat(0x7ad04f), 0, 0.9);
      g.add(dome);
      const spireCount = accent === 'plague' ? 3 : 1;
      for (let i = 0; i < spireCount; i++) {
        const a = (i / spireCount) * Math.PI * 2;
        const spire = mesh(geo('vspire', () => new THREE.ConeGeometry(0.12, 0.7, 5)), glowMat(0x9af06e), Math.cos(a) * 0.55, 1.2, Math.sin(a) * 0.55);
        g.add(spire);
      }
      if (accent === 'cloud') {
        const mist = mesh(geo('vmist', () => new THREE.SphereGeometry(0.9, 10, 8)), glowMat(0x8ad06e), 0, 1.6);
        mist.scale.y = 0.5;
        g.add(mist);
      }
      break;
    }
    case 'warhall': {
      g.add(platform(1.3, 0x8a5a2c));
      const hall = mesh(geo('whall', () => new THREE.CylinderGeometry(0.8, 1.0, 1.4, 6)), mat(0xd08a3c), 0, 1.05);
      g.add(hall);
      g.add(coneRoof(1.1, 0.8, 0x9a6a2c, 2.1));
      const banner = mesh(geo('wbanner', () => new THREE.BoxGeometry(0.12, 0.7, 0.5)), glowMat(0xf5c060), 0.9, 1.4, 0);
      g.add(banner);
      if (accent === 'council') {
        const flag2 = mesh(geo('wflag2', () => new THREE.BoxGeometry(0.12, 0.7, 0.5)), glowMat(0xf5c060), -0.9, 1.4, 0);
        g.add(flag2);
        g.add(ring(1.2, 0.04, 0xf5c060, 2.3));
      } else if (accent === 'beacon') {
        const mast = mesh(geo('wmast', () => new THREE.CylinderGeometry(0.1, 0.16, 1.6, 5)), mat(0x9a6a2c), 0, 3.0);
        g.add(mast);
        g.add(orb(0.28, 0x9fd4f8, 3.9));
      }
      break;
    }
    default: {
      g.add(platform(1.0, def.color));
      break;
    }
  }
  return g;
}

export function buildHeroMesh(heroId: string, color: number): THREE.Group {
  const g = new THREE.Group();
  if (heroId === 'kael') {
    // Armored fighter: torso, shoulder plates, sword.
    g.add(mesh(geo('hbody', () => new THREE.CylinderGeometry(0.35, 0.45, 1.0, 6)), mat(color), 0, 0.6));
    g.add(mesh(geo('hhead', () => new THREE.SphereGeometry(0.22, 8, 6)), mat(0xe8c8a0), 0, 1.35));
    const sword = mesh(geo('hsword', () => new THREE.CylinderGeometry(0.05, 0.08, 1.1, 4)), glowMat(0xf0e8d8), 0.45, 0.9, 0.2);
    sword.rotation.z = -0.5;
    g.add(sword);
    const plate = mesh(geo('hplate', () => new THREE.TorusGeometry(0.35, 0.07, 6, 12)), mat(0x8a4a2c), 0, 0.9);
    plate.rotation.x = Math.PI / 2;
    g.add(plate);
  } else {
    // Robed starcaller: tapered robe, floating orb.
    g.add(mesh(geo('lrobe', () => new THREE.CylinderGeometry(0.18, 0.45, 1.1, 6)), mat(color), 0, 0.55));
    g.add(mesh(geo('lhead', () => new THREE.SphereGeometry(0.2, 8, 6)), mat(0xf0d8c8), 0, 1.3));
    const orbMesh = mesh(geo('lorb', () => new THREE.IcosahedronGeometry(0.24, 1)), glowMat(0xc8a8f8), 0.4, 1.1, 0.2);
    g.add(orbMesh);
    g.add(ring(0.5, 0.04, 0xc8a8f8, 0.4));
  }
  return g;
}