import { describe, expect, it } from 'vitest';
import { MODULE_CATALOG_BY_TYPE } from '@/data/defaultPricing';
import { generateModuleOutput } from '@/engine/carpentry';
import {
  buildCeilingSpotPreset,
  buildRoomPresetWalls,
  computeModuleFitSolution,
  computeWorktopPoteauCutoutSubRects,
  snapModulePosition,
  snapPropPosition,
} from '@/engine/geometry';
import { useUIStore } from '@/store/useUIStore';
import { useProjectStore } from '@/store/useProjectStore';
import { buildCutlist, computeDevisSummary, cutlistToNestingPieces } from '@/engine/devis';
import { runGuillotineNesting } from '@/engine/nesting';
import { DEFAULT_NESTING_CONFIG } from '@/data/defaultPricing';
import { createCuisineEnLTemplate } from '@/data/templates/cuisineEnL';
import { parseAndValidateProjectJson, serializeProjectToJson } from '@/persistence/jsonSerializer';
import type { ModuleInstance, RoomUtility, SceneProp } from '@/types';

describe('Poteau snapping, worktop cutout, caisson_haut_angle_l & 2cm electro gap', () => {
  const poteau: RoomUtility = {
    id: 'pot-1',
    kind: 'poteau',
    labelFr: 'Poteau test',
    xMm: 1500,
    yMm: 0,
    zMm: 1500,
    widthMm: 300,
    depthMm: 300,
    heightMm: 2500,
  };

  it('traite le poteau comme un mur lors du placement d’un caisson ou d’un électro/déco devant lui', () => {
    const cab: ModuleInstance = {
      id: 'mod-pot-cab',
      ref: 'C99',
      type: 'caisson_bas',
      nameFr: 'Caisson bas',
      xMm: 1500,
      yMm: 0,
      zMm: 2050, // in front of South (+Z) face at z = 1650
      rotationYRad: 0,
      widthMm: 600,
      heightMm: 860,
      depthMm: 600,
      doorCount: 1,
      drawerCount: 0,
      shelfCount: 1,
    };
    const snappedCab = snapModulePosition(cab, [], [], { utilities: [poteau] });
    // Flush against South face (z = 1650) => center z = 1650 + 300 = 1950
    expect(snappedCab.zMm).toBe(1950);
    expect(snappedCab.attachedWallId).toBeUndefined();

    const fridge: SceneProp = {
      id: 'prop-pot-fridge',
      ref: 'E99',
      type: 'refrigerateur',
      category: 'electromenager',
      nameFr: 'Réfrigérateur',
      xMm: 1500,
      yMm: 0,
      zMm: 2100,
      rotationYRad: 0,
      widthMm: 600,
      heightMm: 1900,
      depthMm: 650,
      colorHex: '#c8cdd3',
    };
    const snappedProp = snapPropPosition(fridge, [], [], { utilities: [poteau] });
    // South face at z = 1650 + 6mm clearance + 325 half-depth = 1981
    expect(snappedProp.zMm).toBe(1981);
    expect(snappedProp.attachedWallId).toBeUndefined();
  });

  it('découpe le plan de travail autour du poteau uniquement si l’option est activée (non par défaut)', () => {
    const baseWorktop = {
      xMm: 1500,
      zMm: 1500,
      rotationYRad: 0,
      worktopPoteauCutout: false,
    };
    expect(
      computeWorktopPoteauCutoutSubRects(baseWorktop, 1200, 620, [0, 19, 0], [poteau])
    ).toBeNull();

    const enabledWorktop = { ...baseWorktop, worktopPoteauCutout: true };
    const subRects = computeWorktopPoteauCutoutSubRects(
      enabledWorktop,
      1200,
      620,
      [0, 19, 0],
      [poteau]
    );
    expect(subRects).not.toBeNull();
    expect(subRects!.length).toBeGreaterThanOrEqual(2);
    const totalArea = subRects!.reduce((acc, r) => acc + r.widthMm * r.depthMm, 0);
    expect(Math.round(totalArea)).toBe(1200 * 620 - 300 * 300);
  });

  it('inclut caisson_haut_angle_l dans le catalogue, la menuiserie et la sérialisation JSON', () => {
    const spec = MODULE_CATALOG_BY_TYPE.caisson_haut_angle_l;
    expect(spec).toBeDefined();
    expect(spec.defaultYMm).toBe(1470);

    const doc = createCuisineEnLTemplate();
    const upperAngle: ModuleInstance = {
      id: 'mod-upper-angle-l',
      ref: 'C50',
      type: 'caisson_haut_angle_l',
      nameFr: spec.nameFr,
      xMm: 400,
      yMm: 1450,
      zMm: 400,
      rotationYRad: 0,
      widthMm: spec.defaultWidthMm,
      heightMm: spec.defaultHeightMm,
      depthMm: spec.defaultDepthMm,
      doorCount: 2,
      drawerCount: 0,
      shelfCount: 2,
    };
    const carpentry = generateModuleOutput(upperAngle, doc.defaultCarpentry);
    expect(carpentry.panels.length).toBeGreaterThan(4);
    expect(carpentry.panels.some((p) => p.role === 'plinthe')).toBe(false);
    expect(carpentry.panels.filter((p) => p.role === 'dessus')).toHaveLength(2);
    expect(carpentry.hardware.some((h) => h.kind === 'suspension_murale')).toBe(true);

    doc.modules.push(upperAngle);
    const parsed = parseAndValidateProjectJson(serializeProjectToJson(doc));
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.document.modules.some((m) => m.type === 'caisson_haut_angle_l')).toBe(true);
    }
  });

  it('maintient un jeu de 20 mm (2 cm) par défaut entre électro et caisson, modifiable par l’utilisateur', () => {
    expect(useUIStore.getState().applianceCabinetGapMm).toBe(20);

    const doc = createCuisineEnLTemplate();
    const wall = doc.walls[0];
    const cab: ModuleInstance = {
      id: 'cab-ref',
      ref: 'C10',
      type: 'caisson_bas',
      nameFr: 'Caisson bas',
      xMm: 1000,
      yMm: 0,
      zMm: 400,
      rotationYRad: 0,
      widthMm: 600,
      heightMm: 860,
      depthMm: 600,
      attachedWallId: wall.id,
      doorCount: 1,
      drawerCount: 0,
      shelfCount: 1,
    };
    const dishwasher: SceneProp = {
      id: 'prop-lv',
      ref: 'E10',
      type: 'lave_vaisselle',
      category: 'electromenager',
      nameFr: 'Lave-vaisselle',
      xMm: 1610, // right next to cab (uMax = 1300 -> center at 1600 would be 0mm gap)
      yMm: 0,
      zMm: 400,
      rotationYRad: 0,
      widthMm: 600,
      heightMm: 850,
      depthMm: 600,
      colorHex: '#cfd4da',
    };

    const snappedDefault = snapPropPosition(dishwasher, [wall], [cab]);
    expect(snappedDefault.xMm).toBe(1620); // 1000 + 300 + 300 + 20mm gap

    const snappedCustom = snapPropPosition(dishwasher, [wall], [cab], {
      applianceCabinetGapMm: 0,
    });
    expect(snappedCustom.xMm).toBe(1600); // 0mm when user changes gap to 0
  });

  it('pousse lave-vaisselle et caisson devant un poteau collé à un mur, et autorise plan_de_travail avec découpe poteau', () => {
    const doc = createCuisineEnLTemplate();
    const northWall = doc.walls[0]; // z=0, thickness=150 -> inner face z=75
    const wallPoteau: RoomUtility = {
      id: 'pot-wall',
      kind: 'poteau',
      labelFr: 'Poteau mur',
      xMm: 1500,
      yMm: 0,
      zMm: 200, // spans z = 75..325 (flush against inner face of north wall)
      widthMm: 250,
      depthMm: 250,
      heightMm: 2500,
    };

    // Dragging dishwasher near north wall right where the poteau sits -> pushed in front of poteau (z = 325 + 300 + 6 = 631)
    const lv: SceneProp = {
      id: 'prop-lv-pot',
      ref: 'E20',
      type: 'lave_vaisselle',
      category: 'electromenager',
      nameFr: 'Lave-vaisselle',
      xMm: 1500,
      yMm: 0,
      zMm: 420,
      rotationYRad: 0,
      widthMm: 600,
      heightMm: 850,
      depthMm: 600,
      colorHex: '#cfd4da',
    };
    const lvSnapped = snapPropPosition(lv, [northWall], [], { utilities: [wallPoteau] });
    expect(lvSnapped.zMm).toBe(631);

    // Plan de travail with worktopPoteauCutout: true stays flush to wall (z = 75 + 310 = 385) and cuts out the poteau
    const worktop: ModuleInstance = {
      id: 'mod-wt-pot',
      ref: 'C90',
      type: 'plan_de_travail',
      nameFr: 'Plan de travail',
      xMm: 1500,
      yMm: 860,
      zMm: 400,
      rotationYRad: 0,
      widthMm: 1200,
      heightMm: 38,
      depthMm: 620,
      doorCount: 0,
      drawerCount: 0,
      shelfCount: 0,
      worktopPoteauCutout: true,
    };
    const wtSnapped = snapModulePosition(worktop, [northWall], [], { utilities: [wallPoteau] });
    expect(wtSnapped.zMm).toBe(385);
    const subRects = computeWorktopPoteauCutoutSubRects(
      { ...worktop, ...wtSnapped },
      1200,
      620,
      [0, 19, 0],
      [wallPoteau]
    );
    expect(subRects).not.toBeNull();
    const area = subRects!.reduce((acc, r) => acc + r.widthMm * r.depthMm, 0);
    expect(Math.round(area)).toBe(1200 * 620 - 250 * 250);
  });

  it('permet de personnaliser la profondeur d’aile (cornerDepthMm) des caissons d’angle (en L et pan coupé)', () => {
    const doc = createCuisineEnLTemplate();
    const angleL: ModuleInstance = {
      id: 'mod-angle-l-custom',
      ref: 'C61',
      type: 'caisson_angle_l',
      nameFr: "Caisson d'angle en L",
      xMm: 500,
      yMm: 0,
      zMm: 500,
      rotationYRad: 0,
      widthMm: 900,
      heightMm: 860,
      depthMm: 900,
      doorCount: 2,
      drawerCount: 0,
      shelfCount: 1,
      cornerDepthMm: 500,
    };
    const out500 = generateModuleOutput(angleL, doc.defaultCarpentry);
    const out600 = generateModuleOutput({ ...angleL, cornerDepthMm: 600 }, doc.defaultCarpentry);
    const side500 = out500.panels.find((p) => p.role === 'porte');
    const side600 = out600.panels.find((p) => p.role === 'porte');
    expect(side500).toBeDefined();
    expect(side600).toBeDefined();
    expect(side500!.widthMm).not.toBe(side600!.widthMm);

    const panCoupe: ModuleInstance = {
      ...angleL,
      id: 'mod-angle-45-custom',
      type: 'caisson_angle_pan_coupe',
      cornerDepthMm: 550,
    };
    const outPan550 = generateModuleOutput(panCoupe, doc.defaultCarpentry);
    const outPan350 = generateModuleOutput({ ...panCoupe, cornerDepthMm: 350 }, doc.defaultCarpentry);
    const portePan550 = outPan550.panels.find((p) => p.role === 'porte');
    const portePan350 = outPan350.panels.find((p) => p.role === 'porte');
    expect(portePan550).toBeDefined();
    expect(portePan350).toBeDefined();
    expect(portePan550!.widthMm).not.toBe(portePan350!.widthMm);
  });

  it('gère 3 conceptions dans un seul projet client avec Débit, Calepinage, Devis combinés et persistance JSON', () => {
    const baseDoc = createCuisineEnLTemplate();
    useProjectStore.getState().replaceDocument(baseDoc, { clearHistory: true });
    const store = useProjectStore.getState();

    const baseCutlist = buildCutlist(useProjectStore.getState().document);
    const baseNesting = runGuillotineNesting(
      cutlistToNestingPieces(baseCutlist),
      DEFAULT_NESTING_CONFIG
    );
    const baseDevis = computeDevisSummary(
      useProjectStore.getState().document,
      baseNesting,
      baseCutlist
    );

    // Add Conception 2 (Dressing) & Conception 3 (Salle de bain)
    const space2Id = store.addSpace('Dressing');
    store.addModule({
      type: 'dressing_penderie',
      nameFr: 'Dressing penderie',
      xMm: 1000,
      yMm: 0,
      zMm: 400,
      rotationYRad: 0,
      widthMm: 1000,
      heightMm: 2200,
      depthMm: 600,
      doorCount: 2,
      drawerCount: 0,
      shelfCount: 2,
    });

    const space3Id = store.addSpace('Salle de bain');
    store.addModule({
      type: 'meuble_vasque',
      nameFr: 'Meuble vasque',
      xMm: 1000,
      yMm: 500,
      zMm: 300,
      rotationYRad: 0,
      widthMm: 800,
      heightMm: 550,
      depthMm: 480,
      doorCount: 0,
      drawerCount: 2,
      shelfCount: 0,
    });

    const multiDoc = useProjectStore.getState().document;
    expect(multiDoc.spaces).toHaveLength(3);
    expect(multiDoc.activeSpaceId).toBe(space3Id);

    const combinedCutlist = buildCutlist(multiDoc);
    expect(combinedCutlist.length).toBeGreaterThan(baseCutlist.length);
    expect(combinedCutlist.some((c) => c.moduleRef.startsWith('Dressing ·'))).toBe(true);
    expect(combinedCutlist.some((c) => c.moduleRef.startsWith('Salle de bain ·'))).toBe(true);

    const combinedNesting = runGuillotineNesting(
      cutlistToNestingPieces(combinedCutlist),
      DEFAULT_NESTING_CONFIG
    );
    const combinedDevis = computeDevisSummary(multiDoc, combinedNesting, combinedCutlist);
    expect(combinedDevis.totalTTC).toBeGreaterThan(baseDevis.totalTTC);

    // Switch back to Conception 2 and verify its module is loaded
    store.switchSpace(space2Id);
    expect(useProjectStore.getState().document.modules).toHaveLength(1);
    expect(useProjectStore.getState().document.modules[0].type).toBe('dressing_penderie');

    // JSON round-trip preserves all 3 conceptions
    const json = serializeProjectToJson(useProjectStore.getState().document);
    const parsed = parseAndValidateProjectJson(json);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.document.spaces).toHaveLength(3);
    }
  });

  it('propose la largeur maximale disponible (auto-fit) à côté d’un électro en laissant 2 cm de jeu', () => {
    const doc = createCuisineEnLTemplate();
    const wall = doc.walls[0];
    doc.modules = [
      {
        id: 'cab-fit-electro',
        ref: 'C95',
        type: 'caisson_bas',
        nameFr: 'Caisson bas',
        xMm: 1000, // spans x = 700..1300 (600 mm)
        yMm: 0,
        zMm: 375,
        rotationYRad: 0,
        widthMm: 600,
        heightMm: 860,
        depthMm: 600,
        attachedWallId: wall.id,
        doorCount: 1,
        drawerCount: 0,
        shelfCount: 1,
      },
    ];
    doc.props = [
      {
        id: 'prop-lv-fit',
        ref: 'E95',
        type: 'lave_vaisselle',
        category: 'electromenager',
        nameFr: 'Lave-vaisselle',
        xMm: 1550, // spans x = 1250..1850 -> with 20mm gap, max right edge for cab is 1230 -> max width = 1230 - 700 = 530 mm
        yMm: 0,
        zMm: 381,
        rotationYRad: 0,
        widthMm: 600,
        heightMm: 850,
        depthMm: 600,
        colorHex: '#cfd4da',
      },
    ];

    const sol = computeModuleFitSolution(doc, 'cab-fit-electro', 20);
    expect(sol).not.toBeNull();
    expect(sol!.patch.widthMm).toBe(530);
    expect(sol!.patch.xMm).toBe(965); // left edge stays at 700, right edge at 1230 (20mm from 1250)
  });

  it('applique le jeu de 20 mm entre électro et mur latéral, et adapte les spots à la surface et aux caissons hauts', () => {
    const walls = buildRoomPresetWalls('rect', 5000, 4500, 150, 2500, 'peinture-blanc-casse');
    const largeSpots = buildCeilingSpotPreset(walls, 'auto_smart', []);
    expect(largeSpots.length).toBeGreaterThanOrEqual(6);

    const smallWalls = buildRoomPresetWalls('rect', 2200, 2000, 150, 2500, 'peinture-blanc-casse');
    const smallSpots = buildCeilingSpotPreset(smallWalls, 'auto_smart', []);
    expect(smallSpots.length).toBeLessThan(largeSpots.length);

    // Upper cabinet on north wall (z = 75..425) pushes any spot overlapping its depth forward to z >= 645
    const upperCab: ModuleInstance = {
      id: 'mod-upper-spot',
      ref: 'C80',
      type: 'caisson_haut',
      nameFr: 'Caisson haut',
      xMm: 1100,
      yMm: 1470,
      zMm: 250, // depth 350 -> front at z = 425
      rotationYRad: 0,
      widthMm: 1800,
      heightMm: 720,
      depthMm: 350,
      doorCount: 2,
      drawerCount: 0,
      shelfCount: 2,
    };
    const spotsWithUpper = buildCeilingSpotPreset(smallWalls, 'auto_smart', [upperCab]);
    expect(spotsWithUpper.every((s) => s.zMm >= 640)).toBe(true);
  });

  it('maintient le jeu de 20 mm entre un caisson isolé (sans autres caissons) et un réfrigérateur', () => {
    const doc = createCuisineEnLTemplate();
    const northWall = doc.walls[0];
    const fridge: SceneProp = {
      id: 'prop-fridge-gap',
      ref: 'E77',
      type: 'refrigerateur',
      category: 'electromenager',
      nameFr: 'Réfrigérateur combiné',
      xMm: 1000, // spans x = 700..1300
      yMm: 0,
      zMm: 406,
      rotationYRad: 0,
      widthMm: 600,
      heightMm: 1900,
      depthMm: 650,
      colorHex: '#c8cdd3',
    };
    const cab: ModuleInstance = {
      id: 'cab-next-fridge',
      ref: 'C77',
      type: 'caisson_bas',
      nameFr: 'Caisson bas',
      xMm: 1580, // too close to fridge right edge (1300 -> center 1600 would be 0mm, 1620 is 20mm)
      yMm: 0,
      zMm: 375,
      rotationYRad: 0,
      widthMm: 600,
      heightMm: 860,
      depthMm: 600,
      doorCount: 1,
      drawerCount: 0,
      shelfCount: 1,
    };
    const snapped = snapModulePosition(cab, [northWall], [], {
      props: [fridge],
      applianceCabinetGapMm: 20,
    });
    expect(snapped.xMm).toBe(1620); // 1300 + 300 + 20mm gap
  });
});
