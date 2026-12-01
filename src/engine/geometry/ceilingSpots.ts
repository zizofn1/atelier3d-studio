import type {
  CeilingLightingConfig,
  CeilingSpotLight,
  ModuleInstance,
  ModuleType,
  WallSegment,
} from '@/types';
import {
  analyzeWalls,
  computeRoomBounds,
  extractPrimaryRoomPolygon,
  getModuleAxes2D,
  projectPointToWall,
} from './wallMath';
import { findSafeRoomInteriorPoint, isPointInPolygonXZ } from './cameraZones';

export const DEFAULT_SPOT_INTENSITY = 0.6;
export const MIN_SPOT_INTENSITY = 0;
export const MAX_SPOT_INTENSITY = 1.5;

export type CeilingSpotPreset = 'grid_2x2' | 'center_1' | 'line_x' | 'line_z' | 'auto_smart';

const UPPER_OR_TALL_OBSTACLE_TYPES = new Set<ModuleType>([
  'caisson_haut',
  'meuble_haut_vitre',
  'caisson_haut_angle',
  'caisson_haut_angle_l',
  'caisson_haut_angle_aveugle',
  'caisson_sur_frigo',
  'caisson_haut_relevant',
  'colonne',
  'colonne_garde_manger',
  'colonne_mixte_tiroirs_portes',
  'meuble_vitrine',
  'dressing_penderie',
  'dressing_etagere',
  'dressing_tiroirs',
  'portes_battantes',
  'portes_coulissantes',
  'colonne_sdb',
]);

/**
 * Nudges a ceiling spot out of any upper or tall cabinet footprint so it sits
 * cleanly in front of the cabinet (~220 mm past its front face) to illuminate
 * both the doors and countertop without being blocked.
 */
function nudgeSpotClearOfUpperCabinets(
  x: number,
  z: number,
  modules: ModuleInstance[] = []
): [number, number] {
  let sx = x;
  let sz = z;
  const frontMarginMm = 220;
  for (const mod of modules) {
    if (!UPPER_OR_TALL_OBSTACLE_TYPES.has(mod.type) && mod.yMm + mod.heightMm < 1500) {
      continue;
    }
    const { axisX, axisZ } = getModuleAxes2D(mod.rotationYRad);
    const dx = sx - mod.xMm;
    const dz = sz - mod.zMm;
    const lx = dx * axisX.x + dz * axisX.z;
    const lz = dx * axisZ.x + dz * axisZ.z;
    const hw = mod.widthMm / 2 + 60;
    const hd = mod.depthMm / 2;
    if (Math.abs(lx) <= hw && lz >= -hd - 40 && lz < hd + frontMarginMm) {
      const push = hd + frontMarginMm - lz;
      sx += axisZ.x * push;
      sz += axisZ.z * push;
    }
  }
  return [sx, sz];
}

/**
 * Computes the vertical ceiling light position in meters, staying strictly below
 * the ceiling slab even for low ceilings (e.g. 1800 mm -> 1.62 m).
 */
export function computeCeilingLightYM(ceilingHeightMm: number): number {
  return Math.max(0.5, ceilingHeightMm * 0.001 - 0.18);
}

export function buildCeilingSpotPreset(
  walls: WallSegment[],
  preset: CeilingSpotPreset,
  modules: ModuleInstance[] = []
): CeilingSpotLight[] {
  const bounds = computeRoomBounds(walls, true);
  const wallMetrics = analyzeWalls(walls);
  const safePt = findSafeRoomInteriorPoint(walls, wallMetrics);
  const poly = extractPrimaryRoomPolygon(walls);
  const closedPoly = poly && poly.isClosed && poly.points.length >= 3 ? poly.points : null;

  // Real wall clearance: keep spots strictly inside wall interior faces even in narrow rooms (e.g. 1200 mm)
  const minDim = Math.max(100, Math.min(bounds.widthMm, bounds.depthMm));
  const wallMarginMm = Math.min(220, Math.max(60, Math.round(minDim * 0.18)));

  const isInsideWithMargin = (x: number, z: number): boolean => {
    if (closedPoly && !isPointInPolygonXZ({ x, z }, closedPoly)) {
      return false;
    }
    for (const wm of wallMetrics) {
      const proj = projectPointToWall(wm, { x, z });
      const clearanceFromWallFace = proj.distanceToSegmentMm - wm.wall.thicknessMm / 2;
      if (clearanceFromWallFace < wallMarginMm - 1) {
        return false;
      }
    }
    return true;
  };

  const acceptCandidate = (
    accepted: Array<[number, number]>,
    rawX: number,
    rawZ: number
  ): void => {
    const rx = Math.round(rawX);
    const rz = Math.round(rawZ);
    if (!isInsideWithMargin(rx, rz)) return;
    // Reject duplicates / stacked spots closer than 120 mm
    if (accepted.some(([ax, az]) => Math.hypot(ax - rx, az - rz) < 120)) return;
    accepted.push([rx, rz]);
  };

  const toSpotLights = (coords: Array<[number, number]>): CeilingSpotLight[] => {
    const finalCoords: Array<[number, number]> =
      coords.length > 0 ? coords : [[Math.round(safePt.x), Math.round(safePt.z)]];
    return finalCoords.map(([sx, sz], i) => ({
      id: `spot-${i + 1}`,
      labelFr: `Spot ${i + 1}`,
      xMm: sx,
      zMm: sz,
      intensity: 1,
      enabled: true,
    }));
  };

  const cx = bounds.center.x;
  const cz = bounds.center.z;
  const maxSafeDx = Math.max(0, bounds.widthMm / 2 - wallMarginMm - 10);
  const maxSafeDz = Math.max(0, bounds.depthMm / 2 - wallMarginMm - 10);
  const dx = Math.min(1100, maxSafeDx, Math.max(0, bounds.widthMm * 0.24));
  const dz = Math.min(1000, maxSafeDz, Math.max(0, bounds.depthMm * 0.24));

  if (preset === 'center_1') {
    const accepted: Array<[number, number]> = [];
    acceptCandidate(accepted, cx, cz);
    return toSpotLights(accepted);
  }

  if (preset === 'line_x') {
    const step = Math.min(1100, maxSafeDx, Math.max(0, bounds.widthMm * 0.28));
    const accepted: Array<[number, number]> = [];
    if (step >= 120) {
      acceptCandidate(accepted, cx - step, cz);
      acceptCandidate(accepted, cx, cz);
      acceptCandidate(accepted, cx + step, cz);
    } else {
      acceptCandidate(accepted, cx, cz);
    }
    return toSpotLights(accepted);
  }

  if (preset === 'line_z') {
    const step = Math.min(1000, maxSafeDz, Math.max(0, bounds.depthMm * 0.28));
    const accepted: Array<[number, number]> = [];
    if (step >= 120) {
      acceptCandidate(accepted, cx, cz - step);
      acceptCandidate(accepted, cx, cz);
      acceptCandidate(accepted, cx, cz + step);
    } else {
      acceptCandidate(accepted, cx, cz);
    }
    return toSpotLights(accepted);
  }

  if (preset === 'auto_smart') {
    // Area-based grid (~1 spot per 1.5m x 1.5m) shifted clear of upper/tall cabinets
    const netW = Math.max(400, bounds.widthMm - wallMarginMm * 2);
    const netD = Math.max(400, bounds.depthMm - wallMarginMm * 2);
    const cols = Math.max(1, Math.min(5, Math.round(netW / 1500)));
    const rows = Math.max(1, Math.min(5, Math.round(netD / 1500)));
    const minX = bounds.minX + wallMarginMm;
    const minZ = bounds.minZ + wallMarginMm;
    const accepted: Array<[number, number]> = [];
    for (let r = 0; r < rows; r++) {
      const zBase = minZ + ((r + 0.5) / rows) * netD;
      for (let c = 0; c < cols; c++) {
        const xBase = minX + ((c + 0.5) / cols) * netW;
        const [nx, nz] = nudgeSpotClearOfUpperCabinets(xBase, zBase, modules);
        acceptCandidate(accepted, nx, nz);
      }
    }
    return toSpotLights(accepted);
  }

  // Default 2x2 grid: reject points outside L/U polygons instead of stacking them on safePt
  const accepted: Array<[number, number]> = [];
  const xOffsets = dx >= 120 ? [-dx, dx] : [0];
  const zOffsets = dz >= 120 ? [-dz, dz] : [0];
  for (const oz of zOffsets) {
    for (const ox of xOffsets) {
      acceptCandidate(accepted, cx + ox, cz + oz);
    }
  }
  return toSpotLights(accepted);
}

export function resolveCeilingLighting(
  walls: WallSegment[],
  cfg?: CeilingLightingConfig,
  modules?: ModuleInstance[]
): {
  spotIntensity: number;
  spotsEnabled: boolean;
  spots: CeilingSpotLight[];
  isCustomSpots: boolean;
} {
  const rawIntensity = cfg?.spotIntensity ?? DEFAULT_SPOT_INTENSITY;
  const spotIntensity = Math.max(
    MIN_SPOT_INTENSITY,
    Math.min(MAX_SPOT_INTENSITY, Number.isFinite(rawIntensity) ? rawIntensity : DEFAULT_SPOT_INTENSITY)
  );
  const spotsEnabled = cfg?.spotsEnabled ?? true;
  const hasCustom = Array.isArray(cfg?.spots) && cfg.spots.length > 0;
  const spots = hasCustom
    ? cfg!.spots!
    : modules !== undefined
      ? buildCeilingSpotPreset(walls, 'auto_smart', modules)
      : buildCeilingSpotPreset(walls, 'grid_2x2');
  return {
    spotIntensity,
    spotsEnabled,
    spots,
    isCustomSpots: hasCustom,
  };
}
