// Procedural enemy meshes. Each builder returns a group plus the HP bar mesh
// (and an optional shield ring) so the renderer can update them per frame.

import * as THREE from 'three';
import { mat, glowMat, geo } from './materials';
import { ENEMY_TYPES } from '../engine/enemies';

export interface EnemyVisual {
  /** Wrapper group: carries world position; children never rotate with heading. */
  group: THREE.Group;
  /** Body subgroup: rotated to face travel direction. HP bar is NOT inside it. */
  body: THREE.Group;
  hpBar: THREE.Mesh;
  shieldRing?: THREE.Mesh;
  /** Height above ground of the mesh origin offset for flying types. */
  floatHeight: number;
}

function mesh(g: THREE.BufferGeometry, material: THREE.Material, x = 0, y = 0, z = 0): THREE.Mesh {
  const m = new THREE.Mesh(g, material);
  m.position.set(x, y, z);
  return m;
}

function hpBar(width: number, y: number): THREE.Mesh {
  const bar = new THREE.Mesh(geo(`hpbar-${width}`, () => new THREE.PlaneGeometry(width, 0.16)), new THREE.MeshBasicMaterial({ color: 0x58d858 }));
  bar.position.set(0, y, 0);
  return bar;
}

export function buildEnemyMesh(typeId: string): EnemyVisual {
  const type = ENEMY_TYPES[typeId];
  const g = new THREE.Group();
  const body = new THREE.Group();
  const r = type.radius;
  let shieldRing: THREE.Mesh | undefined;

  switch (typeId) {
    case 'grunt': {
      body.add(mesh(geo(`g-body-${r}`, () => new THREE.CylinderGeometry(r * 0.6, r * 0.8, r * 1.6, 6)), mat(type.color), 0, r * 0.8));
      body.add(mesh(geo(`g-head-${r}`, () => new THREE.SphereGeometry(r * 0.45, 8, 6)), mat(type.color), 0, r * 1.8));
      break;
    }
    case 'runner': {
      body.add(mesh(geo(`r-body-${r}`, () => new THREE.ConeGeometry(r * 0.8, r * 2.2, 5)), mat(type.color), 0, r * 1.1));
      body.add(mesh(geo(`r-head-${r}`, () => new THREE.SphereGeometry(r * 0.35, 8, 6)), glowMat(0xf0d878), 0, r * 2.4));
      break;
    }
    case 'armored': {
      body.add(mesh(geo(`a-body-${r}`, () => new THREE.CylinderGeometry(r * 0.7, r * 0.85, r * 1.5, 6)), mat(type.color), 0, r * 0.75));
      const shell = mesh(geo(`a-shell-${r}`, () => new THREE.IcosahedronGeometry(r * 0.9, 0)), mat(0xb8c4d0), 0, r * 1.1);
      shell.scale.y = 0.7;
      body.add(shell);
      break;
    }
    case 'heavy': {
      body.add(mesh(geo(`hv-base-${r}`, () => new THREE.CylinderGeometry(r * 0.9, r * 1.1, r * 0.6, 8)), mat(0x4a3a2c), 0, r * 0.3));
      body.add(mesh(geo(`hv-body-${r}`, () => new THREE.CylinderGeometry(r * 0.75, r * 0.9, r * 1.6, 8)), mat(type.color), 0, r * 1.2));
      const band = mesh(geo(`hv-band-${r}`, () => new THREE.TorusGeometry(r * 0.85, r * 0.12, 6, 12)), glowMat(0xd08040), 0, r * 1.2);
      band.rotation.x = Math.PI / 2;
      body.add(band);
      break;
    }
    case 'wisp': {
      const bod = mesh(geo(`w-body-${r}`, () => new THREE.SphereGeometry(r * 0.8, 10, 8)), glowMat(type.color), 0, 0);
      body.add(bod);
      const halo = mesh(geo(`w-halo-${r}`, () => new THREE.TorusGeometry(r * 1.3, r * 0.1, 6, 14)), glowMat(0xbcf4fc), 0, 0);
      halo.rotation.x = Math.PI / 2;
      body.add(halo);
      break;
    }
    case 'shade': {
      const cone = mesh(geo(`s-cone-${r}`, () => new THREE.ConeGeometry(r * 0.9, r * 2.4, 6)), glowMat(type.color), 0, r * 1.2);
      body.add(cone);
      const core = mesh(geo(`s-core-${r}`, () => new THREE.SphereGeometry(r * 0.4, 8, 6)), glowMat(0xe8d0f8), 0, r * 1.6);
      body.add(core);
      break;
    }
    case 'shielded': {
      body.add(mesh(geo(`sh-body-${r}`, () => new THREE.CylinderGeometry(r * 0.65, r * 0.8, r * 1.5, 6)), mat(type.color), 0, r * 0.75));
      const shield = mesh(geo(`sh-ring-${r}`, () => new THREE.TorusGeometry(r * 1.25, r * 0.14, 6, 16)), glowMat(0x8ab8f8), 0, r * 0.9);
      shield.rotation.x = Math.PI / 2;
      body.add(shield);
      shieldRing = shield;
      break;
    }
    case 'banner': {
      body.add(mesh(geo(`b-base-${r}`, () => new THREE.ConeGeometry(r * 0.8, r * 0.8, 6)), mat(0x6a3a3a), 0, r * 0.4));
      const pole = mesh(geo(`b-pole-${r}`, () => new THREE.CylinderGeometry(r * 0.1, r * 0.14, r * 3.2, 5)), mat(0x8a6a4a), 0, r * 1.6);
      body.add(pole);
      const flag = mesh(geo(`b-flag-${r}`, () => new THREE.BoxGeometry(r * 1.4, r * 0.9, r * 0.1)), glowMat(type.color), r * 0.7, r * 2.6, 0);
      body.add(flag);
      break;
    }
    case 'tyrant': {
      body.add(mesh(geo(`t-body-${r}`, () => new THREE.CylinderGeometry(r * 0.7, r * 1.0, r * 2.2, 8)), mat(type.color), 0, r * 1.1));
      const hornL = mesh(geo(`t-horn-${r}`, () => new THREE.ConeGeometry(r * 0.22, r * 1.0, 5)), glowMat(0xf0a0b0), -r * 0.5, r * 2.4, 0);
      const hornR = mesh(geo(`t-horn2-${r}`, () => new THREE.ConeGeometry(r * 0.22, r * 1.0, 5)), glowMat(0xf0a0b0), r * 0.5, r * 2.4, 0);
      body.add(hornL);
      body.add(hornR);
      const core = mesh(geo(`t-core-${r}`, () => new THREE.IcosahedronGeometry(r * 0.5, 1)), glowMat(0xf8d0e0), 0, r * 1.4);
      body.add(core);
      const crown = mesh(geo(`t-crown-${r}`, () => new THREE.TorusGeometry(r * 0.9, r * 0.1, 6, 16)), glowMat(0xf08090), 0, r * 2.2);
      crown.rotation.x = Math.PI / 2;
      body.add(crown);
      break;
    }
    default: {
      body.add(mesh(geo(`d-body-${r}`, () => new THREE.SphereGeometry(r, 8, 6)), mat(type.color), 0, r));
    }
  }

  // HP bar height varies by archetype. The bar lives on the non-rotating
  // wrapper (not on `body`), so it never inherits the travel-heading rotation
  // that would turn it edge-on to the camera on ±X roads.
  const barY = typeId === 'tyrant' ? r * 3.2 : typeId === 'banner' ? r * 3.6 : r * 2.9;
  const bar = hpBar(Math.max(1.1, r * 2.2), barY);
  g.add(body);
  g.add(bar);

  const floatHeight = type.flying ? 2.6 : 0;

  return { group: g, body, hpBar: bar, shieldRing, floatHeight };
}