import type { ModuleInstance, RoomUtility } from '@/types';
import { getModuleAxes2D } from './wallMath';

export interface WorktopSubRect {
  /** Center X in panel local space (mm) */
  xMm: number;
  /** Center Z in panel local space (mm) — maps to local Y of rotated plan_travail panel */
  zMm: number;
  widthMm: number;
  depthMm: number;
}

interface Rect2D {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

function subtractRect(rects: Rect2D[], cut: Rect2D): Rect2D[] {
  const out: Rect2D[] = [];
  for (const r of rects) {
    const ixMin = Math.max(r.minX, cut.minX);
    const ixMax = Math.min(r.maxX, cut.maxX);
    const izMin = Math.max(r.minZ, cut.minZ);
    const izMax = Math.min(r.maxZ, cut.maxZ);
    if (ixMax - ixMin <= 1 || izMax - izMin <= 1) {
      out.push(r);
      continue;
    }
    if (ixMin > r.minX + 1) {
      out.push({ minX: r.minX, maxX: ixMin, minZ: r.minZ, maxZ: r.maxZ });
    }
    if (r.maxX > ixMax + 1) {
      out.push({ minX: ixMax, maxX: r.maxX, minZ: r.minZ, maxZ: r.maxZ });
    }
    if (izMin > r.minZ + 1) {
      out.push({ minX: ixMin, maxX: ixMax, minZ: r.minZ, maxZ: izMin });
    }
    if (r.maxZ > izMax + 1) {
      out.push({ minX: ixMin, maxX: ixMax, minZ: izMax, maxZ: r.maxZ });
    }
  }
  return out;
}

/**
 * Computes non-overlapping sub-rectangles for a `plan_travail` panel when `worktopPoteauCutout`
 * is enabled on the module and one or more structural `poteau` utilities overlap it in XZ.
 * Returns `null` when no cutout is enabled or no poteau overlaps.
 */
export function computeWorktopPoteauCutoutSubRects(
  module: Pick<
    ModuleInstance,
    'xMm' | 'zMm' | 'rotationYRad' | 'worktopPoteauCutout'
  >,
  panelWidthMm: number,
  panelDepthMm: number,
  panelPosMm: [number, number, number],
  utilities: RoomUtility[] = []
): WorktopSubRect[] | null {
  if (!module.worktopPoteauCutout) return null;
  const poteaux = utilities.filter(
    (u) => u.kind === 'poteau' && u.widthMm > 0 && u.depthMm > 0
  );
  if (poteaux.length === 0) return null;

  const { axisX, axisZ } = getModuleAxes2D(module.rotationYRad);
  const hw = panelWidthMm / 2;
  const hd = panelDepthMm / 2;
  let rects: Rect2D[] = [{ minX: -hw, maxX: hw, minZ: -hd, maxZ: hd }];
  let hasCut = false;

  for (const p of poteaux) {
    const phw = p.widthMm / 2;
    const phd = p.depthMm / 2;
    const corners = [
      { x: p.xMm - phw, z: p.zMm - phd },
      { x: p.xMm + phw, z: p.zMm - phd },
      { x: p.xMm + phw, z: p.zMm + phd },
      { x: p.xMm - phw, z: p.zMm + phd },
    ];

    let minX = Infinity;
    let maxX = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;
    for (const c of corners) {
      const dx = c.x - module.xMm;
      const dz = c.z - module.zMm;
      const lx = dx * axisX.x + dz * axisX.z - panelPosMm[0];
      const lz = dx * axisZ.x + dz * axisZ.z - panelPosMm[2];
      if (lx < minX) minX = lx;
      if (lx > maxX) maxX = lx;
      if (lz < minZ) minZ = lz;
      if (lz > maxZ) maxZ = lz;
    }

    const clampedMinX = Math.max(-hw, minX);
    const clampedMaxX = Math.min(hw, maxX);
    const clampedMinZ = Math.max(-hd, minZ);
    const clampedMaxZ = Math.min(hd, maxZ);
    if (clampedMaxX - clampedMinX > 2 && clampedMaxZ - clampedMinZ > 2) {
      hasCut = true;
      rects = subtractRect(rects, {
        minX: clampedMinX,
        maxX: clampedMaxX,
        minZ: clampedMinZ,
        maxZ: clampedMaxZ,
      });
    }
  }

  if (!hasCut) return null;
  return rects.map((r) => ({
    xMm: (r.minX + r.maxX) / 2,
    zMm: (r.minZ + r.maxZ) / 2,
    widthMm: Math.max(1, r.maxX - r.minX),
    depthMm: Math.max(1, r.maxZ - r.minZ),
  }));
}
