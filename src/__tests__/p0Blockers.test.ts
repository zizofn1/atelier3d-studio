import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createCuisineEnLTemplate } from '@/data/templates/cuisineEnL';
import { MODULE_CATALOG_BY_TYPE } from '@/data/defaultPricing';
import { generateKitchenModule } from '@/engine/carpentry';
import {
  analyzeWalls,
  buildRoomPresetWalls,
  computeLCornerWingMm,
  computeModuleFitSolution,
  computeWallMiterAlpha,
  computeWallPolygon2D,
  findInteriorSpawnPosition,
  getModuleCorners2D,
  moduleToFootprints2D,
} from '@/engine/geometry';
import {
  PROJECT_MIRROR_KEY_PREFIX,
  clearStorageWarning,
  deleteProject,
  getProject,
  getStorageWarning,
  listProjects,
  resetInMemoryProjectStore,
  saveProject,
} from '@/persistence/indexedDb';
import type { ModuleInstance, ProjectDocument, WallSegment } from '@/types';

describe('P0-1 — Mirror localStorage par projet, résilient et sans résurrection', () => {
  beforeEach(() => {
    resetInMemoryProjectStore();
    clearStorageWarning();
  });

  it('utilise une clé par projet sans thumbnailDataUrl et ignore une clé corrompue sans écraser les autres', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      const docA = { ...createCuisineEnLTemplate(), id: 'proj-a', name: 'Projet A' };
      const docB = { ...createCuisineEnLTemplate(), id: 'proj-b', name: 'Projet B' };
      await saveProject(docA);
      await saveProject(docB);

      expect(localStorage.getItem('atelier3d_project_mirror_v1')).toBeNull();
      const rawA = localStorage.getItem(`${PROJECT_MIRROR_KEY_PREFIX}proj-a`);
      expect(rawA).toBeTruthy();
      expect(JSON.parse(rawA!).thumbnailDataUrl).toBe('');

      // Corrupt another key
      localStorage.setItem(`${PROJECT_MIRROR_KEY_PREFIX}proj-corrupt`, '{not-valid-json');

      const docC = { ...createCuisineEnLTemplate(), id: 'proj-c', name: 'Projet C' };
      await saveProject(docC);

      const projects = await listProjects();
      const ids = projects.map((p) => p.id);
      expect(ids).toContain('proj-a');
      expect(ids).toContain('proj-b');
      expect(ids).toContain('proj-c');
      // Corrupt key must not have been overwritten or caused data loss
      expect(localStorage.getItem(`${PROJECT_MIRROR_KEY_PREFIX}proj-corrupt`)).toBe(
        '{not-valid-json'
      );
      expect(warnSpy).toHaveBeenCalled();
    } finally {
      warnSpy.mockRestore();
    }
  });

  it('signale un avertissement en cas de QuotaExceededError sur le mirror', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const setItemSpy = vi.spyOn(localStorage, 'setItem').mockImplementation(() => {
      throw new DOMException('Quota exceeded', 'QuotaExceededError');
    });
    try {
      clearStorageWarning();
      const doc = { ...createCuisineEnLTemplate(), id: 'proj-quota', name: 'Quota' };
      await saveProject(doc);
      expect(getStorageWarning()).toBe('mirror_quota');
    } finally {
      setItemSpy.mockRestore();
      warnSpy.mockRestore();
    }
  });

  it('supprime aussi la clé mirror sans résurrection dans listProjects/getProject', async () => {
    const doc = { ...createCuisineEnLTemplate(), id: 'proj-del', name: 'À supprimer' };
    await saveProject(doc);
    expect(localStorage.getItem(`${PROJECT_MIRROR_KEY_PREFIX}proj-del`)).toBeTruthy();

    await deleteProject('proj-del');
    expect(localStorage.getItem(`${PROJECT_MIRROR_KEY_PREFIX}proj-del`)).toBeNull();
    expect(await getProject('proj-del')).toBeNull();
    const list = await listProjects();
    expect(list.some((p) => p.id === 'proj-del')).toBe(false);
  });

  it('ne réécrit pas 20 projets lors de la sauvegarde du 21e et ne fait aucun write en lecture', async () => {
    for (let i = 1; i <= 20; i++) {
      await saveProject({
        ...createCuisineEnLTemplate(),
        id: `proj-bulk-${i}`,
        name: `Projet ${i}`,
      });
    }

    const setItemSpy = vi.spyOn(localStorage, 'setItem');
    try {
      await listProjects();
      await getProject('proj-bulk-5');
      expect(setItemSpy).toHaveBeenCalledTimes(0);

      await saveProject({
        ...createCuisineEnLTemplate(),
        id: 'proj-bulk-21',
        name: 'Projet 21',
      });
      const mirrorWrites = setItemSpy.mock.calls.filter(([k]) =>
        String(k).startsWith(PROJECT_MIRROR_KEY_PREFIX)
      );
      expect(mirrorWrites).toHaveLength(1);
      expect(mirrorWrites[0][0]).toBe(`${PROJECT_MIRROR_KEY_PREFIX}proj-bulk-21`);
    } finally {
      setItemSpy.mockRestore();
    }
  });
});

describe('P0-2 — testYOverlap gate active et bornes verticales exactes', () => {
  it('autorise un caisson bas sous un meuble haut et sous une fenêtre haute dans le même XZ', () => {
    const walls = buildRoomPresetWalls('rect', 2400, 2400, 150, 2500, 'peinture-blanc-casse', 'w');
    const northWall = walls[0];
    const upperCabinet: ModuleInstance = {
      id: 'mod-upper',
      ref: 'M01',
      type: 'caisson_haut',
      nameFr: 'Meuble haut',
      xMm: 1200,
      yMm: 1470,
      zMm: 250,
      widthMm: 1800,
      heightMm: 720,
      depthMm: 350,
      rotationYRad: 0,
      doorCount: 2,
      drawerCount: 0,
      shelfCount: 2,
      attachedWallId: northWall.id,
    };

    const doc: ProjectDocument = {
      ...createCuisineEnLTemplate(),
      walls,
      modules: [upperCabinet],
      openings: [
        {
          id: 'win-high',
          wallId: northWall.id,
          kind: 'fenetre',
          offsetFromStartMm: 400,
          widthMm: 1600,
          heightMm: 1100,
          sillHeightMm: 1050,
        },
      ],
      props: [],
      utilities: [],
    };

    const spawn = findInteriorSpawnPosition(doc, MODULE_CATALOG_BY_TYPE.caisson_bas, northWall.id);
    // Base cabinet (y=0, h=860) does not overlap upperCabinet [1470..2190] or window [1050..2150]
    expect(spawn.attachedWallId).toBe(northWall.id);
    expect(spawn.yMm).toBe(0);
    // Must spawn inside the north wall span directly beneath the upper cabinet & window
    expect(spawn.xMm).toBeGreaterThanOrEqual(300);
    expect(spawn.xMm).toBeLessThanOrEqual(2100);
  });
});

describe('P0-3 — AutoFit par projection des 4 coins pour tous les angles et sans perte de 1 mm', () => {
  const makeRectDoc = (mod: ModuleInstance): ProjectDocument => {
    const walls = buildRoomPresetWalls('rect', 3000, 3000, 150, 2500, 'peinture-blanc-casse', 'af');
    return {
      ...createCuisineEnLTemplate(),
      walls,
      modules: [mod],
      openings: [],
      props: [],
      utilities: [],
    };
  };

  for (const deg of [0, 30, 45, 90]) {
    it(`rogne proprement un meuble pivoté à ${deg}° contre un mur sans qu'aucun coin ne dépasse`, () => {
      const rad = (deg * Math.PI) / 180;
      // Place cabinet near East wall (interior face at x = 3000) so it penetrates into the wall for all angles
      const mod: ModuleInstance = {
        id: `mod-rot-${deg}`,
        ref: 'M01',
        type: 'caisson_bas',
        nameFr: 'Caisson',
        xMm: 2800,
        yMm: 0,
        zMm: 1500,
        widthMm: 800,
        heightMm: 860,
        depthMm: 600,
        rotationYRad: rad,
        doorCount: 1,
        drawerCount: 0,
        shelfCount: 1,
      };

      const doc = makeRectDoc(mod);
      const sol = computeModuleFitSolution(doc, mod.id);
      expect(sol).not.toBeNull();

      const fitted: ModuleInstance = { ...mod, ...sol!.patch };
      const corners = getModuleCorners2D(fitted);
      const wallMetrics = analyzeWalls(doc.walls);
      const eastWall = wallMetrics[1];
      const faceX = eastWall.midpoint.x + eastWall.inwardNormal.x * (eastWall.wall.thicknessMm / 2);
      const faceZ = eastWall.midpoint.z + eastWall.inwardNormal.z * (eastWall.wall.thicknessMm / 2);

      for (const c of corners) {
        const signed =
          (c.x - faceX) * eastWall.inwardNormal.x + (c.z - faceZ) * eastWall.inwardNormal.z;
        expect(signed).toBeGreaterThanOrEqual(-0.2);
      }
    });
  }

  it('ne perd pas 1 mm sur un ajustement qui tombe exactement juste', () => {
    // East wall interior face is at x = 3000. Cabinet centered at x = 2700, W = 700 -> x in [2350..3050].
    // Exact trimmed width keeping left edge at 2350 and trimming right edge to 3000 = 650 mm exact.
    const mod: ModuleInstance = {
      id: 'mod-exact',
      ref: 'M01',
      type: 'caisson_bas',
      nameFr: 'Caisson exact',
      xMm: 2700,
      yMm: 0,
      zMm: 1500,
      widthMm: 700,
      heightMm: 860,
      depthMm: 600,
      rotationYRad: 0,
      doorCount: 1,
      drawerCount: 0,
      shelfCount: 1,
    };
    const doc = makeRectDoc(mod);
    const sol = computeModuleFitSolution(doc, mod.id);
    expect(sol).not.toBeNull();
    expect(sol!.patch.widthMm).toBe(650);
  });
});

describe('P0-4 — L-corner : empreinte collision identique à la construction menuiserie', () => {
  it('partage exactement la même largeur d’aile entre collision et génération de panneaux', () => {
    const doc = createCuisineEnLTemplate();
    for (const [W, D] of [
      [900, 900],
      [1000, 1000],
      [800, 800],
    ] as const) {
      const mod: ModuleInstance = {
        id: `l-${W}`,
        ref: 'M01',
        type: 'caisson_angle_l',
        nameFr: 'Angle en L',
        xMm: 0,
        yMm: 0,
        zMm: 0,
        widthMm: W,
        heightMm: 860,
        depthMm: D,
        rotationYRad: 0,
        doorCount: 2,
        drawerCount: 0,
        shelfCount: 1,
      };
      const expectedWing = computeLCornerWingMm(W, D);
      const footprints = moduleToFootprints2D(mod);
      expect(footprints).toHaveLength(2);
      // North arm depth == expectedWing, East arm width == expectedWing
      expect(footprints[0].halfD * 2).toBe(expectedWing);
      expect(footprints[1].halfW * 2).toBe(expectedWing);

      const built = generateKitchenModule(mod, doc.defaultCarpentry);
      const leftReturn = built.panels.find((p) => p.role === 'joue_gauche');
      const rightReturn = built.panels.find((p) => p.role === 'joue_droite');
      expect(leftReturn).toBeDefined();
      expect(rightReturn).toBeDefined();
      const T = doc.defaultCarpentry.boardThickness;
      // Constructed wing = return panel depth + facade thickness == collision wing
      expect(leftReturn!.widthMm + T).toBe(expectedWing);
      expect(rightReturn!.widthMm + T).toBe(expectedWing);
    }
  });
});

describe('P0-5 — Miter 3D CW vs CCW et angle aigu à 45°', () => {
  it('inverse alpha lorsque inwardNormal pointe vers -Z (pièce CW) et préserve la symétrie', () => {
    const thicknessM = 0.15;
    // CCW: inwardNormal aligns with +Z -> vz = +halfT gives alpha = 1
    expect(computeWallMiterAlpha(thicknessM / 2, thicknessM, 1)).toBeCloseTo(1, 6);
    expect(computeWallMiterAlpha(-thicknessM / 2, thicknessM, 1)).toBeCloseTo(0, 6);
    // CW: inwardNormal aligns with -Z -> vz = -halfT gives alpha = 1
    expect(computeWallMiterAlpha(-thicknessM / 2, thicknessM, -1)).toBeCloseTo(1, 6);
    expect(computeWallMiterAlpha(thicknessM / 2, thicknessM, -1)).toBeCloseTo(0, 6);
  });

  it('produit un vrai miter sans jour sur un coin à 45°', () => {
    const walls: WallSegment[] = [
      {
        id: 'w1',
        labelFr: 'Mur 1',
        startMm: [0, 0],
        endMm: [2000, 0],
        thicknessMm: 150,
        heightMm: 2500,
        materialId: 'peinture-blanc-casse',
      },
      {
        id: 'w2',
        labelFr: 'Mur 2',
        // Meets w1 at (2000, 0) turning sharply back at 45° interior angle
        startMm: [2000, 0],
        endMm: [586, 1414],
        thicknessMm: 150,
        heightMm: 2500,
        materialId: 'peinture-blanc-casse',
      },
      {
        id: 'w3',
        labelFr: 'Mur 3',
        startMm: [586, 1414],
        endMm: [0, 0],
        thicknessMm: 150,
        heightMm: 2500,
        materialId: 'peinture-blanc-casse',
      },
    ];

    const metrics = analyzeWalls(walls);
    const poly1 = computeWallPolygon2D(metrics[0], metrics);
    const poly2 = computeWallPolygon2D(metrics[1], metrics);
    // Shared 45° corner: w1's endIn/endOut must meet w2's startIn/startOut cleanly (no butt fallback gap)
    expect(Math.hypot(poly1[1].x - poly2[0].x, poly1[1].z - poly2[0].z)).toBeLessThan(2);
    expect(Math.hypot(poly1[2].x - poly2[3].x, poly1[2].z - poly2[3].z)).toBeLessThan(2);
  });
});
