// Geometry + path math for the engine. Pure TS.

import type { PathDef, Vec2 } from './types';

export interface PreparedPath {
  waypoints: Vec2[];
  /** Cumulative distance at each waypoint. */
  cum: number[];
  totalLength: number;
}

export function preparePath(def: PathDef): PreparedPath {
  const cum: number[] = [0];
  let total = 0;
  for (let i = 1; i < def.waypoints.length; i++) {
    const a = def.waypoints[i - 1];
    const b = def.waypoints[i];
    total += Math.hypot(b.x - a.x, b.z - a.z);
    cum.push(total);
  }
  return { waypoints: def.waypoints, cum, totalLength: total };
}

/** Position along a path at travelled distance d (clamped), written into `out`.
 * Allocation-free variant for per-frame hot paths (A-P1): the engine reuses one
 * scratch Vec2 for enemy movement instead of allocating per enemy per frame. */
export function pointAtPathInto(path: PreparedPath, d: number, out: Vec2): Vec2 {
  const { waypoints, cum, totalLength } = path;
  const dd = Math.max(0, Math.min(d, totalLength));
  // Binary search for the segment.
  let lo = 0;
  let hi = cum.length - 1;
  while (lo < hi - 1) {
    const mid = (lo + hi) >> 1;
    if (cum[mid] <= dd) lo = mid;
    else hi = mid;
  }
  const a = waypoints[lo];
  const b = waypoints[hi];
  const segLen = cum[hi] - cum[lo] || 1;
  const t = (dd - cum[lo]) / segLen;
  out.x = a.x + (b.x - a.x) * t;
  out.z = a.z + (b.z - a.z) * t;
  return out;
}

/** Position along a path at travelled distance d (clamped). Allocates a fresh Vec2. */
export function pointAtPath(path: PreparedPath, d: number): Vec2 {
  return pointAtPathInto(path, d, { x: 0, z: 0 });
}

/** Heading angle (radians, atan2 style) at travelled distance d. */
export function headingAtPath(path: PreparedPath, d: number): number {
  const p1 = pointAtPath(path, Math.max(0, d - 0.001));
  const p2 = pointAtPath(path, Math.min(path.totalLength, d + 0.001));
  return Math.atan2(p2.x - p1.x, p2.z - p1.z);
}

/** Minimum distance from point to a path polyline (squared). */
export function distToPathSq(path: PreparedPath, x: number, z: number): number {
  const w = path.waypoints;
  let best = Infinity;
  for (let i = 1; i < w.length; i++) {
    const ax = w[i - 1].x;
    const az = w[i - 1].z;
    const bx = w[i].x;
    const bz = w[i].z;
    const dx = bx - ax;
    const dz = bz - az;
    const lenSq = dx * dx + dz * dz || 1;
    let t = ((x - ax) * dx + (z - az) * dz) / lenSq;
    t = Math.max(0, Math.min(1, t));
    const px = ax + dx * t;
    const pz = az + dz * t;
    const d2 = (x - px) * (x - px) + (z - pz) * (z - pz);
    if (d2 < best) best = d2;
  }
  return best;
}

/** Deterministic PRNG (mulberry32) so tests are reproducible. */
export function makeRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}