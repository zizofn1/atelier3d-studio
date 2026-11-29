/**
 * Single source of truth for L-shaped corner cabinet (`caisson_angle_l`) wing width.
 * Shared between 2D/3D collision footprints and carpentry panel construction
 * so screen collision and manufactured panels can never diverge.
 */
export const L_CORNER_WING_MAX_MM = 600;
export const L_CORNER_WING_MIN_MM = 300;
export const L_CORNER_WING_RATIO = 0.67;

export function computeLCornerWingMm(widthMm: number, depthMm: number): number {
  const minDim = Math.min(widthMm, depthMm);
  const rawWing = Math.min(
    L_CORNER_WING_MAX_MM,
    Math.max(L_CORNER_WING_MIN_MM, Math.round(minDim * L_CORNER_WING_RATIO))
  );
  return Math.min(minDim, rawWing);
}
