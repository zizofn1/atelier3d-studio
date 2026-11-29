import { describe, expect, it } from 'vitest';
import { DEFAULT_CARPENTRY_PARAMS, DEFAULT_NESTING_CONFIG } from '@/data/defaultPricing';
import { createCuisineEnLTemplate } from '@/data/templates/cuisineEnL';
import { generateDressingModule, generateKitchenModule } from '@/engine/carpentry';
import { computeColonneOvenNicheMm } from '@/engine/carpentry/nicheSpec';
import { rotateEdges90CW } from '@/engine/devis/edgeRotation';
import {
  analyzeWalls,
  buildCeilingSpotPreset,
  buildRoomPresetWalls,
  computeCeilingLightYM,
  computeMultiModuleSpacingMoves,
  extractPrimaryRoomPolygon,
  isPointInPolygonXZ,
  projectPointToWall,
  snapPropPosition,
} from '@/engine/geometry';
import { runGuillotineNesting } from '@/engine/nesting/guillotine';
import { verifyNestingResult } from '@/engine/nesting/verifier';
import type { ModuleInstance, NestingPieceInput } from '@/types';

describe('P1-1 — Espacement multi-modules sur Z utilise depthMm (ou étendue projetée)', () => {
  it('place 3 modules W=900, D=600 avec écart 0 aux centres z0, z0+600, z0+1200', () => {
    const z0 = 500;
    const mods: ModuleInstance[] = [0, 1, 2].map((i) => ({
      id: `m-${i}`,
      ref: `M0${i + 1}`,
      type: 'caisson_bas',
      nameFr: 'Caisson',
      xMm: 1000,
      yMm: 0,
      zMm: z0 + i * 700,
      widthMm: 900,
      heightMm: 860,
      depthMm: 600,
      rotationYRad: 0,
      doorCount: 1,
      drawerCount: 0,
      shelfCount: 1,
    }));

    const moves = computeMultiModuleSpacingMoves(mods, [], 0);
    expect(moves.map((m) => m.zMm)).toEqual([z0, z0 + 600, z0 + 1200]);
  });

  it('utilise l’étendue projetée sur Z lorsqu’un module est pivoté à 90°', () => {
    const z0 = 600;
    const mods: ModuleInstance[] = [0, 1].map((i) => ({
      id: `mr-${i}`,
      ref: `M0${i + 1}`,
      type: 'caisson_bas',
      nameFr: 'Caisson pivoté',
      xMm: 1000,
      yMm: 0,
      zMm: z0 + i * 1000,
      widthMm: 900,
      heightMm: 860,
      depthMm: 600,
      rotationYRad: Math.PI / 2,
      doorCount: 1,
      drawerCount: 0,
      shelfCount: 1,
    }));

    const moves = computeMultiModuleSpacingMoves(mods, [], 0);
    // Rotated 90°: width (900) lies along Z
    expect(moves.map((m) => m.zMm)).toEqual([z0, z0 + 900]);
  });
});

describe('P1-2 — Dressing portes coulissantes : nombre exact d’étagères fabriquées', () => {
  for (const widthMm of [1600, 2200]) {
    const expectedBays = widthMm > 1800 ? 3 : 2;
    it(`répartit exactement shelfCount (0 à 12) sur ${expectedBays} baies (W=${widthMm})`, () => {
      for (let shelfCount = 0; shelfCount <= 12; shelfCount++) {
        const mod: ModuleInstance = {
          id: `dress-${widthMm}-${shelfCount}`,
          ref: 'D01',
          type: 'portes_coulissantes',
          nameFr: 'Dressing coulissant',
          xMm: 0,
          yMm: 0,
          zMm: 0,
          widthMm,
          heightMm: 2200,
          depthMm: 600,
          rotationYRad: 0,
          doorCount: 2,
          drawerCount: 0,
          shelfCount,
        };
        const out = generateDressingModule(mod, DEFAULT_CARPENTRY_PARAMS);
        const shelfPanels = out.panels.filter((p) => p.role === 'etagere');
        expect(shelfPanels).toHaveLength(shelfCount);
        const taquets = out.hardware.find((h) => h.kind === 'taquet')?.quantity ?? 0;
        expect(taquets).toBe(shelfCount * 4);
      }
    });
  }
});

describe('P1-3 — Spots de plafond : dans la pièce (étroite / L) et sous la dalle', () => {
  it('garde tous les spots strictement à l’intérieur d’une pièce étroite de 1200 mm', () => {
    const walls = buildRoomPresetWalls('rect', 1200, 2400, 150, 2500, 'peinture-blanc-casse', 'narrow');
    const wallMetrics = analyzeWalls(walls);
    const poly = extractPrimaryRoomPolygon(walls)!.points;
    const spots = buildCeilingSpotPreset(walls, 'grid_2x2');

    expect(spots.length).toBeGreaterThanOrEqual(1);
    for (const sp of spots) {
      expect(isPointInPolygonXZ({ x: sp.xMm, z: sp.zMm }, poly)).toBe(true);
      for (const wm of wallMetrics) {
        const proj = projectPointToWall(wm, { x: sp.xMm, z: sp.zMm });
        expect(proj.distanceToSegmentMm - wm.wall.thicknessMm / 2).toBeGreaterThan(50);
      }
    }
  });

  it('rejette les points hors polygone dans une pièce en L sans empilement', () => {
    const walls = buildRoomPresetWalls('l', 4000, 3400, 150, 2500, 'peinture-blanc-casse', 'lroom');
    const poly = extractPrimaryRoomPolygon(walls)!.points;
    const spots = buildCeilingSpotPreset(walls, 'grid_2x2');

    expect(spots.length).toBeGreaterThanOrEqual(1);
    for (const sp of spots) {
      expect(isPointInPolygonXZ({ x: sp.xMm, z: sp.zMm }, poly)).toBe(true);
    }
    // No duplicate / stacked spots
    for (let i = 0; i < spots.length; i++) {
      for (let j = i + 1; j < spots.length; j++) {
        expect(Math.hypot(spots[i].xMm - spots[j].xMm, spots[i].zMm - spots[j].zMm)).toBeGreaterThanOrEqual(120);
      }
    }
  });

  it('place ceilingY et le spot de nuit sous la dalle pour plafonds 1800 / 2180 / 2500 mm', () => {
    for (const hMm of [1800, 2180, 2500]) {
      const y = computeCeilingLightYM(hMm);
      const slabM = hMm * 0.001;
      expect(y).toBeLessThan(slabM);
      expect(y + 0.08).toBeLessThan(slabM);
      expect(y).toBeGreaterThanOrEqual(0.5);
    }
  });
});

describe('P1-4 — Écarts fabrication : rotation chants 90°, niche four, centrage tiroirs îlot', () => {
  it('effectue une vraie rotation 90° horaire des chants (ordre 4) cohérente avec nesting & verifier', () => {
    const start = { top: '2', right: '0.4', bottom: 'none', left: '2' } as const;
    const r1 = rotateEdges90CW(start);
    expect(r1).toEqual({ top: '2', right: '2', bottom: '0.4', left: 'none' });
    // 4 rotations = identity
    const r4 = rotateEdges90CW(rotateEdges90CW(rotateEdges90CW(r1)));
    expect(r4).toEqual(start);

    const piece: NestingPieceInput = {
      id: 'p1',
      moduleRef: 'M01',
      partNameFr: 'Panneau',
      materialId: 'mela_blanc',
      thicknessMm: 18,
      widthMm: 1900,
      heightMm: 700,
      grain: 'none',
      edges: { ...start },
    };
    const cfg = {
      ...DEFAULT_NESTING_CONFIG,
      sheet: { ...DEFAULT_NESTING_CONFIG.sheet, widthMm: 1000, heightMm: 2000 },
    };
    const res = runGuillotineNesting([piece], cfg);
    const placed = res.groups[0].sheets[0].placements[0];
    expect(placed.rotated).toBe(true);
    expect(placed.edges).toEqual(r1);
    expect(verifyNestingResult(res, cfg, [piece]).ok).toBe(true);
  });

  it('aligne la position Y du four encastré sur la niche exacte de la colonne (797 mm pour H=2150)', () => {
    const doc = createCuisineEnLTemplate();
    const colonne: ModuleInstance = {
      id: 'col-four',
      ref: 'M10',
      type: 'colonne',
      colonneVariant: 'four',
      nameFr: 'Colonne four',
      xMm: 1500,
      yMm: 0,
      zMm: 400,
      widthMm: 600,
      heightMm: 2150,
      depthMm: 600,
      rotationYRad: 0,
      doorCount: 2,
      drawerCount: 1,
      shelfCount: 2,
    };

    const niche = computeColonneOvenNicheMm(2150, 100, true, 18);
    expect(Math.round(niche.yOvenBottomMm)).toBe(797);

    const snapped = snapPropPosition(
      {
        id: 'prop-four',
        ref: 'P01',
        category: 'electromenager',
        nameFr: 'Four encastrable',
        type: 'four_encastrable',
        xMm: 1520,
        yMm: 500,
        zMm: 420,
        widthMm: 595,
        heightMm: 595,
        depthMm: 560,
        rotationYRad: 0,
      },
      doc.walls,
      [colonne],
      { ceilingHeightMm: doc.ceilingHeightMm }
    );
    expect(snapped.snappedConstraint).toBe('niche');
    expect(snapped.yMm).toBe(Math.round(niche.yOvenBottomMm));
  });

  it('centre les façades et caissons de tiroirs de l’îlot à 0.1 mm près (largeurs paires et impaires)', () => {
    for (const W of [1400, 1401]) {
      const island: ModuleInstance = {
        id: `ilot-${W}`,
        ref: 'M20',
        type: 'ilot_central',
        nameFr: 'Îlot central',
        xMm: 0,
        yMm: 0,
        zMm: 0,
        widthMm: W,
        heightMm: 900,
        depthMm: 900,
        rotationYRad: 0,
        doorCount: 0,
        drawerCount: 4,
        shelfCount: 0,
      };
      const out = generateKitchenModule(island, DEFAULT_CARPENTRY_PARAMS);
      const T = DEFAULT_CARPENTRY_PARAMS.boardThickness;

      // 1. Outer drawer facades must be centered symmetrically around x = 0
      const facades = out.panels.filter((p) => p.role === 'tiroir_facade');
      expect(facades).toHaveLength(4);
      const avgFacadeX = facades.reduce((s, p) => s + p.positionMm[0], 0) / facades.length;
      expect(Math.abs(avgFacadeX)).toBeLessThan(0.1);

      // 2. Inner drawer boxes inside left bay [-W/2 + T, -T/2] must be centered inside the bay cavity (zero 4.5 mm drift)
      const expectedLeftBayCenter = (-W / 2 + T + -T / 2) / 2;
      const leftDrawerBacks = out.panels.filter(
        (p) => p.role === 'tiroir_arriere' && p.positionMm[0] < 0
      );
      expect(leftDrawerBacks.length).toBeGreaterThan(0);
      for (const p of leftDrawerBacks) {
        expect(Math.abs(p.positionMm[0] - expectedLeftBayCenter)).toBeLessThan(0.1);
      }
    }
  });
});
