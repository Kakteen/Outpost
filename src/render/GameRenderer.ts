// GameRenderer: owns the Three.js scene, camera and per-frame synchronization
// with the GameEngine. The engine stays pure; all visuals live here.

import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type { GameEngine, EngineEffect } from '../engine/GameEngine';
import type { Theme } from '../engine/types';
import { buildWorld } from './worldMeshes';
import { buildTowerMesh, buildHeroMesh } from './towerMeshes';
import { buildEnemyMesh, type EnemyVisual } from './enemyMeshes';
import { geo } from './materials';
import { statsFor } from '../engine/towers';
import { HERO_DEFS } from '../engine/heroes';
import { headingAtPath, type PreparedPath } from '../engine/geometry';

const SKY_COLORS: Record<Theme, number> = {
  forest: 0x9fd0e8,
  desert: 0xf0d8b0,
  frozen: 0xc8e8f8,
  volcanic: 0x48282c,
};

/** Reusable frame camera direction (elevation ~56°) — never reallocated (A-P1). */
const FRAME_DIR = new THREE.Vector3(0, 0.828, 0.561).normalize();
/** Scratch vectors for per-frame math — reused, never reallocated (A-P1). */
const scratchA = new THREE.Vector3();
const scratchB = new THREE.Vector3();
const UNIT_Y = new THREE.Vector3(0, 1, 0);

export class GameRenderer {
  private engine: GameEngine;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private controls: OrbitControls;
  private groundMesh: THREE.Mesh;
  private worldGroup: THREE.Group;

  private enemyVisuals = new Map<number, EnemyVisual>();
  private enemyVisualTypes = new Map<number, string>();
  private enemyPools = new Map<string, EnemyVisual[]>();
  private towerMeshes = new Map<number, THREE.Group>();
  private heroMeshes = new Map<number, THREE.Group>();
  private projMeshes: THREE.Mesh[] = [];
  private effectMeshes = new Map<number, THREE.Object3D>();
  /** Path data precomputed once by the engine — never rebuilt per frame. */
  private paths: PreparedPath[];
  private resizeObserver: ResizeObserver | null = null;

  private ghostGroup: THREE.Group | null = null;
  private cellHighlight: THREE.Mesh;
  private rangeRing: THREE.Mesh;

  /** Per-frame id sets, hoisted and cleared instead of reallocated (A-P1). */
  private aliveIds = new Set<number>();
  private towerIds = new Set<number>();
  private heroIds = new Set<number>();
  private effectIds = new Set<number>();
  /** Renderer-owned raycaster + NDC scratch for pointer→cell mapping (A-P1). */
  private raycaster = new THREE.Raycaster();
  private ndcScratch = new THREE.Vector2();

  private disposed = false;

  constructor(engine: GameEngine) {
    this.engine = engine;
    this.paths = engine.paths;
    const map = engine.map;
    const worldW = map.gridW * map.cellSize;
    const worldH = map.gridH * map.cellSize;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(SKY_COLORS[map.theme]);
    this.scene.fog = new THREE.Fog(SKY_COLORS[map.theme], Math.max(worldW, worldH) * 1.4, Math.max(worldW, worldH) * 2.6);

    this.renderer = new THREE.WebGLRenderer({ antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));

    this.camera = new THREE.PerspectiveCamera(45, 1, 0.1, 2000);
    const cx = worldW / 2;
    const cz = worldH / 2;
    const span = Math.max(worldW, worldH);
    this.camera.position.set(cx, span * 0.62, cz + span * 0.42);
    this.camera.lookAt(cx, 0, cz);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.target.set(cx, 0, cz);
    this.controls.enablePan = false;
    this.controls.maxPolarAngle = 1.15;
    this.controls.minDistance = span * 0.35;
    this.controls.maxDistance = span * 1.6;
    this.controls.enableDamping = true;

    // Lighting.
    const hemi = new THREE.HemisphereLight(0xffffff, 0x303040, 0.85);
    this.scene.add(hemi);
    const dir = new THREE.DirectionalLight(0xfff2e0, 0.9);
    dir.position.set(cx + span * 0.4, span * 0.8, cz - span * 0.3);
    this.scene.add(dir);

    // World (terrain, roads, core, scenery).
    this.worldGroup = buildWorld(engine);
    this.scene.add(this.worldGroup);
    this.groundMesh = this.worldGroup.children[0] as THREE.Mesh;

    // Cell highlight + range ring (reused).
    this.cellHighlight = new THREE.Mesh(
      geo('cellhl', () => new THREE.PlaneGeometry(map.cellSize * 0.96, map.cellSize * 0.96)),
      new THREE.MeshBasicMaterial({ color: 0x58d858, transparent: true, opacity: 0.45 }),
    );
    this.cellHighlight.rotation.x = -Math.PI / 2;
    this.cellHighlight.visible = false;
    this.scene.add(this.cellHighlight);

    this.rangeRing = new THREE.Mesh(
      geo('rangeRing', () => new THREE.RingGeometry(0.92, 1, 48)),
      new THREE.MeshBasicMaterial({ color: 0x9fd4f8, transparent: true, opacity: 0.5, side: THREE.DoubleSide }),
    );
    this.rangeRing.rotation.x = -Math.PI / 2;
    this.rangeRing.visible = false;
    this.scene.add(this.rangeRing);
  }

  attach(container: HTMLElement): void {
    container.appendChild(this.renderer.domElement);
    this.resize();
    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(container);
  }

  private resize(): void {
    const el = this.renderer.domElement;
    const parent = el.parentElement;
    if (!parent) return;
    const w = parent.clientWidth;
    const h = parent.clientHeight;
    if (w === 0 || h === 0) return;
    // updateStyle=false: the canvas is sized via CSS (`.canvas-host canvas`)
    // to exactly fill its container while the drawing buffer stays HiDPI.
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.frameCamera();
  }

  /**
   * Position the camera so the whole map fits on screen with a margin,
   * regardless of viewport aspect. Keeps the fixed viewing angle.
   */
  private frameCamera(): void {
    const map = this.engine.map;
    const worldW = map.gridW * map.cellSize;
    const worldH = map.gridH * map.cellSize;
    const margin = 1.18;
    const tanHalf = Math.tan((this.camera.fov * Math.PI) / 360);
    const aspect = Math.max(0.4, this.camera.aspect);
    const dV = (worldH * margin) / 2 / tanHalf;
    const dH = (worldW * margin) / 2 / (tanHalf * aspect);
    const dist = Math.max(
      this.controls.minDistance,
      Math.min(this.controls.maxDistance, Math.max(dV, dH)),
    );
    const target = this.controls.target;
    this.camera.position.copy(target).addScaledVector(FRAME_DIR, dist);
    this.camera.lookAt(target);
  }

  /** Convert a pointer event to a grid cell (or null if off-map). */
  cellFromPointer(clientX: number, clientY: number): { gx: number; gz: number } | null {
    const rect = this.renderer.domElement.getBoundingClientRect();
    const ndc = this.ndcScratch.set(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1,
    );
    this.raycaster.setFromCamera(ndc, this.camera);
    const hits = this.raycaster.intersectObject(this.groundMesh);
    if (hits.length === 0) return null;
    const p = hits[0].point;
    const map = this.engine.map;
    const gx = Math.floor(p.x / map.cellSize);
    const gz = Math.floor(p.z / map.cellSize);
    if (gx < 0 || gz < 0 || gx >= map.gridW || gz >= map.gridH) return null;
    return { gx, gz };
  }

  // -------------------------------------------------------------------------
  // Placement ghost & range ring
  // -------------------------------------------------------------------------

  setGhost(defId: string | null): void {
    if (this.ghostGroup) {
      this.scene.remove(this.ghostGroup);
      this.ghostGroup = null;
    }
    if (defId) {
      this.ghostGroup = buildTowerMesh(defId, null);
      this.scene.add(this.ghostGroup);
    }
    this.cellHighlight.visible = !!defId;
  }

  updateGhost(gx: number, gz: number, valid: boolean, range: number): void {
    const map = this.engine.map;
    const x = (gx + 0.5) * map.cellSize;
    const z = (gz + 0.5) * map.cellSize;
    if (this.ghostGroup) this.ghostGroup.position.set(x, 0, z);
    this.cellHighlight.position.set(x, 0.08, z);
    (this.cellHighlight.material as THREE.MeshBasicMaterial).color.set(valid ? 0x58d858 : 0xe05050);
    this.showRange(x, z, range, valid ? 0x9fd4f8 : 0xe05050);
  }

  showRange(x: number, z: number, range: number, color: number): void {
    this.rangeRing.position.set(x, 0.1, z);
    this.rangeRing.scale.setScalar(range);
    (this.rangeRing.material as THREE.MeshBasicMaterial).color.set(color);
    this.rangeRing.visible = true;
  }

  hideRange(): void {
    this.rangeRing.visible = false;
  }

  /** Highlight a cell (used for hero-spot placement hints). */
  highlightCell(gx: number, gz: number, valid: boolean): void {
    const map = this.engine.map;
    const x = (gx + 0.5) * map.cellSize;
    const z = (gz + 0.5) * map.cellSize;
    this.cellHighlight.position.set(x, 0.08, z);
    (this.cellHighlight.material as THREE.MeshBasicMaterial).color.set(valid ? 0x9fd4f8 : 0xe05050);
    this.cellHighlight.visible = true;
  }

  clearHighlight(): void {
    this.cellHighlight.visible = false;
  }

  /** Rebuild a tower's mesh (after upgrade/branch change). */
  refreshTowerMesh(id: number): void {
    const existing = this.towerMeshes.get(id);
    if (existing) {
      this.scene.remove(existing);
      this.towerMeshes.delete(id);
    }
    const tower = this.engine.towers.find((t) => t.id === id);
    if (!tower) return;
    const meshGroup = buildTowerMesh(tower.defId, tower.branchId);
    meshGroup.position.set(tower.x, 0, tower.z);
    this.scene.add(meshGroup);
    this.towerMeshes.set(id, meshGroup);
  }

  /** Range of a tower def at a given level/branch (for ghost + selection). */
  static towerRange(defId: string, level: number, branchId: string | null): number {
    return statsFor(defId, level, branchId).range;
  }

  // -------------------------------------------------------------------------
  // Per-frame synchronization with engine state
  // -------------------------------------------------------------------------

  sync(): void {
    if (this.disposed) return;
    this.controls.update();
    const engine = this.engine;
    const t = engine.time;

    // --- Enemies: spawn/recycle meshes, update transforms. ---
    this.aliveIds.clear();
    const paths = this.paths; // prepared once by the engine, reused here
    // Camera-right axis for billboarded HP bars, computed once per frame (A-M1).
    const camRight = scratchA.set(1, 0, 0).applyQuaternion(this.camera.quaternion);
    for (const e of engine.enemies) {
      if (e.dead || e.leaked) continue;
      this.aliveIds.add(e.id);
      let vis = this.enemyVisuals.get(e.id);
      if (!vis) {
        const pool = this.enemyPools.get(e.typeId) ?? [];
        vis = pool.pop() ?? buildEnemyMesh(e.typeId);
        this.enemyPools.set(e.typeId, pool);
        this.enemyVisualTypes.set(e.id, e.typeId);
        this.scene.add(vis.group);
        this.enemyVisuals.set(e.id, vis);
      }
      const type = vis;
      const bob = type.floatHeight > 0 ? Math.sin(t * 3 + e.id) * 0.35 : 0;
      type.group.position.set(e.x, type.floatHeight + bob, e.z);
      // Rotate only the body; the HP bar is billboarded to face the camera
      // every frame, so it stays readable from any orbit angle (A-M1). The
      // wrapper keeps the enrage pulse scale — only the bar mesh is billboarded.
      type.body.rotation.y = headingAtPath(paths[e.pathIndex], e.distance);
      type.hpBar.quaternion.copy(this.camera.quaternion);
      // HP bar: shrink along the camera-right axis and offset the anchor the
      // same way, so the fill reads correctly however the camera is orbited.
      // (The camera's right vector is horizontal — its y component is always 0
      // for a world-up lookAt camera — so only x/z need the offset.)
      const frac = Math.max(0, Math.min(1, e.hp / e.maxHp));
      const barW = (type.hpBar.geometry as THREE.PlaneGeometry).parameters.width;
      const off = -(1 - frac) * barW * 0.5;
      type.hpBar.scale.x = Math.max(0.02, frac);
      type.hpBar.position.x = camRight.x * off;
      type.hpBar.position.z = camRight.z * off;
      (type.hpBar.material as THREE.MeshBasicMaterial).color.setHex(frac > 0.5 ? 0x58d858 : frac > 0.25 ? 0xe0c040 : 0xe05050);
      if (type.shieldRing) type.shieldRing.visible = e.shield > 0;
      // Enrage tint: scale pulse.
      const pulse = e.enraged ? 1 + Math.sin(t * 8) * 0.06 : 1;
      type.group.scale.setScalar(pulse);
    }
    // Recycle dead visuals back into per-type pools.
    for (const [id, vis] of this.enemyVisuals) {
      if (!this.aliveIds.has(id)) {
        this.scene.remove(vis.group);
        const typeId = this.enemyVisualTypes.get(id) ?? '';
        const pool = this.enemyPools.get(typeId) ?? [];
        pool.push(vis);
        this.enemyPools.set(typeId, pool);
        this.enemyVisualTypes.delete(id);
        this.enemyVisuals.delete(id);
      }
    }

    // --- Towers: create meshes for new towers, remove sold ones. ---
    this.towerIds.clear();
    for (const tower of engine.towers) {
      this.towerIds.add(tower.id);
      if (!this.towerMeshes.has(tower.id)) {
        const meshGroup = buildTowerMesh(tower.defId, tower.branchId);
        meshGroup.position.set(tower.x, 0, tower.z);
        this.scene.add(meshGroup);
        this.towerMeshes.set(tower.id, meshGroup);
      }
    }
    for (const [id, meshGroup] of this.towerMeshes) {
      if (!this.towerIds.has(id)) {
        this.scene.remove(meshGroup);
        this.towerMeshes.delete(id);
      }
    }

    // --- Heroes. ---
    this.heroIds.clear();
    for (const hero of engine.heroes) {
      this.heroIds.add(hero.id);
      if (!this.heroMeshes.has(hero.id)) {
        const meshGroup = buildHeroMesh(hero.defId, HERO_DEFS[hero.defId]?.color ?? 0xffffff);
        meshGroup.position.set(hero.x, 0, hero.z);
        this.scene.add(meshGroup);
        this.heroMeshes.set(hero.id, meshGroup);
      }
    }
    for (const [id, meshGroup] of this.heroMeshes) {
      if (!this.heroIds.has(id)) {
        this.scene.remove(meshGroup);
        this.heroMeshes.delete(id);
      }
    }

    // --- Projectiles (pooled spheres). Each pooled mesh owns its material:
    // re-coloring on reuse must never mutate a shared cached material (A1). ---
    let projIdx = 0;
    for (const proj of engine.projectiles) {
      if (!proj.active) continue;
      let mesh = this.projMeshes[projIdx];
      if (!mesh) {
        mesh = new THREE.Mesh(geo('proj', () => new THREE.SphereGeometry(0.14, 6, 5)), new THREE.MeshBasicMaterial({ color: proj.color }));
        this.projMeshes.push(mesh);
        this.scene.add(mesh);
      } else {
        (mesh.material as THREE.MeshBasicMaterial).color.setHex(proj.color);
      }
      mesh.position.set(proj.x, 0.8, proj.z);
      mesh.visible = true;
      projIdx++;
    }
    for (let i = projIdx; i < this.projMeshes.length; i++) this.projMeshes[i].visible = false;

    // --- Effects: beams, blasts, bursts. ---
    this.effectIds.clear();
    for (const fx of engine.effects) {
      this.effectIds.add(fx.id);
      if (!this.effectMeshes.has(fx.id)) {
        this.effectMeshes.set(fx.id, this.buildEffectMesh(fx));
        this.scene.add(this.effectMeshes.get(fx.id)!);
      }
      const obj = this.effectMeshes.get(fx.id)!;
      const fade = fx.remaining / fx.ttl;
      this.updateEffectMesh(obj, fx, fade);
    }
    for (const [id, obj] of this.effectMeshes) {
      if (!this.effectIds.has(id)) {
        this.scene.remove(obj);
        obj.traverse((o) => {
          const m = o as THREE.Mesh;
          if (m.material) (m.material as THREE.Material).dispose();
        });
        this.effectMeshes.delete(id);
      }
    }

    // Draw the frame. This also refreshes every matrixWorld, which the
    // pointer raycasting in cellFromPointer() depends on.
    this.renderer.render(this.scene, this.camera);
  }

  private buildEffectMesh(fx: EngineEffect): THREE.Object3D {
    const matl = new THREE.MeshBasicMaterial({ color: fx.color, transparent: true, opacity: 0.9 });
    if (fx.kind === 'beam') {
      const geoUnit = geo('beamUnit', () => new THREE.CylinderGeometry(0.06, 0.06, 1, 5));
      const mesh = new THREE.Mesh(geoUnit, matl);
      return mesh;
    }
    if (fx.kind === 'blast') {
      const mesh = new THREE.Mesh(geo('blastShell', () => new THREE.SphereGeometry(1, 10, 8)), matl);
      return mesh;
    }
    const mesh = new THREE.Mesh(geo('burstRing', () => new THREE.TorusGeometry(1, 0.12, 6, 24)), matl);
    mesh.rotation.x = Math.PI / 2;
    return mesh;
  }

  private updateEffectMesh(obj: THREE.Object3D, fx: EngineEffect, fade: number): void {
    const matl = (obj as THREE.Mesh).material as THREE.MeshBasicMaterial;
    matl.opacity = 0.9 * fade;
    if (fx.kind === 'beam') {
      const dx = fx.bx - fx.ax;
      const dz = fx.bz - fx.az;
      const len = Math.hypot(dx, dz) || 0.001;
      obj.position.set((fx.ax + fx.bx) / 2, 1.0, (fx.az + fx.bz) / 2);
      obj.scale.set(1, len, 1);
      const dir = scratchB.set(dx, 0, dz).normalize();
      obj.quaternion.setFromUnitVectors(UNIT_Y, dir);
    } else if (fx.kind === 'blast') {
      const progress = 1 - fade;
      const r = fx.radius * (0.3 + progress * 0.9);
      obj.position.set(fx.ax, 0.6, fx.az);
      obj.scale.setScalar(Math.max(0.05, r));
    } else {
      const progress = 1 - fade;
      obj.position.set(fx.ax, 0.8, fx.az);
      obj.scale.setScalar(Math.max(0.05, fx.radius * (0.2 + progress)));
    }
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;
    this.controls.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}