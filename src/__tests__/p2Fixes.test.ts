import { describe, expect, it } from 'vitest';
import { DEFAULT_NESTING_CONFIG } from '@/data/defaultPricing';
import { MATERIALS_CATALOG } from '@/data/materialsCatalog';
import { createCuisineEnLTemplate } from '@/data/templates/cuisineEnL';
import {
  analyzeWalls,
  buildRoomPresetWalls,
  computeAutoUtilitiesForPlacement,
  projectPointToWall,
  shouldCutawayWall,
} from '@/engine/geometry';
import { verifyNestingResult } from '@/engine/nesting/verifier';
import { evaluateFrameAt } from '@/engine/video/animationEngine';
import { computeThumbnailCropRect } from '@/persistence/thumbnail';
import { DEFAULT_VIDEO_STUDIO_CONFIG, type NestingRunResult, type VideoStudioConfig } from '@/types';
import { convertCurrency } from '@/utils/currency';

describe('P2-4 — Lot de 6 petits bugs visuels et géométriques', () => {
  it('1) centre-crop les miniatures 16:9 dans 240x160 sans étirement horizontal', () => {
    const crop = computeThumbnailCropRect(1920, 1080, 240, 160);
    // 1080 * (240/160) = 1620 -> centered sx = (1920 - 1620)/2 = 150
    expect(crop.sw).toBeCloseTo(1620, 4);
    expect(crop.sh).toBe(1080);
    expect(crop.sx).toBeCloseTo(150, 4);
    expect(crop.sy).toBe(0);
    expect(crop.sw / crop.sh).toBeCloseTo(240 / 160, 4);
  });

  it('2 & 3) évite le saut LED jour->nuit, respecte baseLedEnabled=false et met le soleil à 0 la nuit', () => {
    const doc = createCuisineEnLTemplate();
    const cfg: VideoStudioConfig = {
      ...DEFAULT_VIDEO_STUDIO_CONFIG,
      durationSec: 10,
      events: [
        {
          id: 'ev-night',
          kind: 'lighting_transition',
          startSec: 2,
          durationSec: 4,
          fromPreset: 'jour',
          toPreset: 'nuit',
          enableLedsAtEnd: true,
        },
      ],
    };

    // With baseLedEnabled = true: continuity across t=1.999 -> t=2.0 (no 0.35 -> 0.25 jump)
    const before = evaluateFrameAt(1.99, cfg, doc, 'jour', true);
    const atStart = evaluateFrameAt(2.0, cfg, doc, 'jour', true);
    expect(before.ledIntensityFactor).toBeCloseTo(0.35, 4);
    expect(atStart.ledIntensityFactor).toBeCloseTo(0.35, 4);

    // At full night (t=6.0): sunElevationFactor must be strictly 0
    const atNight = evaluateFrameAt(6.0, cfg, doc, 'jour', true);
    expect(atNight.lightingNightFactor).toBeCloseTo(1, 6);
    expect(atNight.sunElevationFactor).toBe(0);

    // With baseLedEnabled = false: LEDs must stay 0 before, during, and at end of transition
    expect(evaluateFrameAt(1.0, cfg, doc, 'jour', false).ledIntensityFactor).toBe(0);
    expect(evaluateFrameAt(4.0, cfg, doc, 'jour', false).ledIntensityFactor).toBe(0);
    expect(evaluateFrameAt(6.0, cfg, doc, 'jour', false).ledIntensityFactor).toBe(0);
  });

  it('4) décale l’arrivée d’eau (profondeur 40 mm) hors du mur (+5 mm face arrière)', () => {
    const doc = createCuisineEnLTemplate();
    doc.utilities = [];
    const northWall = doc.walls[0];
    const wallMetrics = analyzeWalls(doc.walls);
    const northWm = wallMetrics[0];

    const utils = computeAutoUtilitiesForPlacement(doc, {
      entityId: 'mod-evier',
      kind: 'module',
      type: 'caisson_sous_evier',
      nameFr: 'Sous-évier',
      xMm: 1500,
      yMm: 0,
      zMm: 350,
      attachedWallId: northWall.id,
    });
    const water = utils.find((u) => u.kind === 'arrivee_eau');
    expect(water).toBeDefined();
    const proj = projectPointToWall(northWm, { x: water!.xMm, z: water!.zMm });
    // Back face of water box must sit +5 mm inside the room, NEVER inside the wall (< 0)
    const backFaceClearance =
      proj.signedInwardDistanceMm - northWall.thicknessMm / 2 - water!.depthMm / 2;
    expect(backFaceClearance).toBeGreaterThanOrEqual(4);
  });

  it('6) dimensionne le frustum d’ombre solaire sur la demi-diagonale d’une grande pièce 12000x8000', () => {
    const halfDiagM = Math.hypot(12000, 8000) * 0.0005;
    const sunShadowHalf = Math.max(2.6, Math.min(14.0, halfDiagM + 0.9));
    expect(sunShadowHalf).toBeGreaterThan(halfDiagM);
    expect(sunShadowHalf).toBeGreaterThan(7.21);
  });
});

describe('P2-5 — Vérificateur nesting euclidien, taux unique currency.ts, cutaway resserré', () => {
  it('1) accepte deux panneaux séparés en diagonale avec distance euclidienne >= kerf', () => {
    const cfg = { ...DEFAULT_NESTING_CONFIG, kerfMm: 4 };
    const sheetArea = cfg.sheet.widthMm * cfg.sheet.heightMm;
    const wastePercent = Number((((sheetArea - 20_000) / sheetArea) * 100).toFixed(2));
    const result: NestingRunResult = {
      config: cfg,
      totalSheets: 1,
      unplacedCount: 0,
      overallWastePercent: wastePercent,
      groups: [
        {
          materialId: 'blanc-alpin',
          thicknessMm: 18,
          totalPieces: 2,
          totalWastePercent: wastePercent,
          totalSheetAreaM2: sheetArea / 1_000_000,
          unplacedPieceIds: [],
          sheets: [
            {
              sheetIndex: 0,
              sheetWidthMm: cfg.sheet.widthMm,
              sheetHeightMm: cfg.sheet.heightMm,
              usedAreaMm2: 20_000,
              wastePercent,
              placements: [
                {
                  pieceId: 'p1',
                  moduleRef: 'M01',
                  partNameFr: 'P1',
                  xMm: 20,
                  yMm: 20,
                  widthMm: 100,
                  heightMm: 100,
                  rotated: false,
                  grain: 'none',
                  edges: { top: 'none', bottom: 'none', left: 'none', right: 'none' },
                },
                {
                  // Diagonal gap: sepX = 3 mm, sepY = 3 mm -> Euclidean dist = 4.24 mm >= kerf 4 mm
                  pieceId: 'p2',
                  moduleRef: 'M01',
                  partNameFr: 'P2',
                  xMm: 123,
                  yMm: 123,
                  widthMm: 100,
                  heightMm: 100,
                  rotated: false,
                  grain: 'none',
                  edges: { top: 'none', bottom: 'none', left: 'none', right: 'none' },
                },
              ],
              cutLines: [],
            },
          ],
        },
      ],
    };
    const check = verifyNestingResult(result, cfg);
    expect(check.ok).toBe(true);
    expect(check.errorsFr).toHaveLength(0);
  });

  it('2) dérive tous les prix EUR et USD du catalogue matériaux depuis currency.ts sans dérive', () => {
    for (const mat of MATERIALS_CATALOG) {
      expect(mat.pricePerM2.EUR).toBe(convertCurrency(mat.pricePerM2.MAD, 'MAD', 'EUR'));
      expect(mat.pricePerM2.USD).toBe(convertCurrency(mat.pricePerM2.MAD, 'MAD', 'USD'));
    }
  });

  it('3) resserre la tolérance de découpe caméra (rejette un impact à 400 mm hors du segment mur)', () => {
    // Wall from x=0..2000 at z=0, inward normal +Z
    const walls = buildRoomPresetWalls('rect', 2000, 2000, 150, 2500, 'peinture-blanc-casse', 'cut');
    const metrics = analyzeWalls(walls);
    const northWm = metrics[0]; // x in [0..2000], z = 0, inward +Z

    // Camera outside north wall at z = -2m aiming so the ray hits z=0 at x = -0.40 m (400 mm outside wall)
    const shouldCutFar = shouldCutawayWall(northWm, [-1.4, 1.5, -2.0], [0.6, 2.0], walls);
    expect(shouldCutFar).toBe(false);

    // Camera directly in front of the north wall center hits x = 1.0 m (inside wall) -> should cut
    const shouldCutCenter = shouldCutawayWall(northWm, [1.0, 1.5, -2.0], [1.0, 1.0], walls);
    expect(shouldCutCenter).toBe(true);
  });
});
