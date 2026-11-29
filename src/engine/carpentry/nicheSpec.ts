/**
 * Shared niche geometry for built-in appliances inside tall kitchen columns (`colonne` with `four` variant).
 * Single source of truth used by both carpentry generation and appliance snapping so the oven/microwave
 * always sits flush on its fixed shelf without vertical offset drift.
 */
export interface ColonneOvenNicheSpec {
  plinthHeightMm: number;
  carcassHeightMm: number;
  lowerHeightMm: number;
  ovenHeightMm: number;
  yOvenBottomMm: number;
  yOvenTopMm: number;
  yMicrowaveBottomMm: number;
}

export function computeColonneOvenNicheMm(
  moduleHeightMm: number,
  requestedPlinthMm: number,
  hasPlinth = true,
  boardThicknessMm = 18
): ColonneOvenNicheSpec {
  const plinthHeightMm =
    hasPlinth === false ? 0 : Math.min(requestedPlinthMm, Math.max(0, moduleHeightMm - 300));
  const carcassHeightMm = Math.max(100, moduleHeightMm - plinthHeightMm);
  const lowerHeightMm = Math.min(Math.max(300, carcassHeightMm * 0.34), 740);
  const ovenHeightMm = Math.min(595, Math.max(300, carcassHeightMm - lowerHeightMm - 350));
  const yOvenBottomMm = plinthHeightMm + lowerHeightMm;
  const yOvenTopMm = yOvenBottomMm + ovenHeightMm;
  const yMicrowaveBottomMm = yOvenTopMm + boardThicknessMm;

  return {
    plinthHeightMm,
    carcassHeightMm,
    lowerHeightMm,
    ovenHeightMm,
    yOvenBottomMm,
    yOvenTopMm,
    yMicrowaveBottomMm,
  };
}
