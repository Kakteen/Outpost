// Shared geometry/material caches for the renderer.

import * as THREE from 'three';

const materials = new Map<number, THREE.MeshLambertMaterial>();
const basicMaterials = new Map<number, THREE.MeshBasicMaterial>();

/** Cached Lambert material by 0xRRGGBB color. */
export function mat(color: number): THREE.MeshLambertMaterial {
  let m = materials.get(color);
  if (!m) {
    m = new THREE.MeshLambertMaterial({ color });
    materials.set(color, m);
  }
  return m;
}

/** Cached unlit Basic material by color. */
export function basicMat(color: number): THREE.MeshBasicMaterial {
  let m = basicMaterials.get(color);
  if (!m) {
    m = new THREE.MeshBasicMaterial({ color });
    basicMaterials.set(color, m);
  }
  return m;
}

/** Emissive-style material (Basic with color, used for glowing bits). */
export function glowMat(color: number): THREE.MeshBasicMaterial {
  return basicMat(color);
}

/** Geometry cache keyed by string. Entries are bounded by the fixed set of
 * mesh keys/colors and are intentionally reused across games — there is no
 * dispose path, and none is needed. */
const geometries = new Map<string, THREE.BufferGeometry>();

export function geo(key: string, make: () => THREE.BufferGeometry): THREE.BufferGeometry {
  let g = geometries.get(key);
  if (!g) {
    g = make();
    geometries.set(key, g);
  }
  return g;
}