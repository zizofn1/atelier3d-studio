import type { ModuleType, ScenePropType } from '@/types';
import { MODULE_CATALOG_BY_TYPE } from '@/data/defaultPricing';
import { PROPS_CATALOG_BY_TYPE } from '@/data/propsCatalog';
import {
  computeAutoUtilitiesForPlacement,
  snapModulePosition,
  snapPropPosition,
} from '@/engine/geometry';
import { useProjectStore } from '@/store/useProjectStore';
import { useUIStore, type PendingPlacement } from '@/store/useUIStore';

export interface GhostPreviewPose {
  xMm: number;
  yMm: number;
  zMm: number;
  rotationYRad: number;
  widthMm: number;
  heightMm: number;
  depthMm: number;
  attachedWallId?: string;
}

/**
 * Computes the snapped preview pose for a pending catalog module/prop at `(rawXMm, rawZMm)`.
 */
export function computePendingPlacementPose(
  pending: PendingPlacement,
  rawXMm: number,
  rawZMm: number
): GhostPreviewPose {
  const doc = useProjectStore.getState().document;
  const ui = useUIStore.getState();

  if (pending.kind === 'module') {
    const spec = MODULE_CATALOG_BY_TYPE[pending.type];
    const snapped = snapModulePosition(
      {
        id: '__pending_mod__',
        ref: 'NEW',
        type: pending.type,
        nameFr: spec.nameFr,
        xMm: rawXMm,
        yMm: spec.defaultYMm,
        zMm: rawZMm,
        rotationYRad: 0,
        widthMm: spec.defaultWidthMm,
        heightMm: spec.defaultHeightMm,
        depthMm: spec.defaultDepthMm,
        doorCount: spec.defaultDoorCount,
        drawerCount: spec.defaultDrawerCount,
        shelfCount: spec.defaultShelfCount,
      },
      doc.walls,
      doc.modules,
      {
        ceilingHeightMm: doc.ceilingHeightMm,
        utilities: doc.utilities,
        props: doc.props,
        applianceCabinetGapMm: ui.applianceCabinetGapMm,
      }
    );
    return {
      xMm: snapped.xMm,
      yMm: snapped.yMm,
      zMm: snapped.zMm,
      rotationYRad: snapped.rotationYRad,
      widthMm: spec.defaultWidthMm,
      heightMm: spec.defaultHeightMm,
      depthMm: spec.defaultDepthMm,
      attachedWallId: snapped.attachedWallId,
    };
  }

  const spec = PROPS_CATALOG_BY_TYPE[pending.type];
  const snapped = snapPropPosition(
    {
      id: '__pending_prop__',
      ref: 'NEW',
      type: pending.type,
      category: spec.category,
      nameFr: spec.nameFr,
      xMm: rawXMm,
      yMm: spec.defaultYMm,
      zMm: rawZMm,
      rotationYRad: 0,
      widthMm: spec.defaultWidthMm,
      heightMm: spec.defaultHeightMm,
      depthMm: spec.defaultDepthMm,
      colorHex: spec.defaultColorHex,
      finish: spec.defaultFinish,
      tvSizeInches: spec.supportsTvSize ? 55 : undefined,
      tvMountMode: spec.supportsTvSize ? 'mural' : undefined,
      hoodMountMode: spec.supportsHoodMount ? 'murale' : undefined,
    },
    doc.walls,
    doc.modules,
    {
      freePlacement: ui.freePlacementMode,
      ceilingHeightMm: doc.ceilingHeightMm,
      utilities: doc.utilities,
      applianceCabinetGapMm: ui.applianceCabinetGapMm,
    }
  );
  return {
    xMm: snapped.xMm,
    yMm: snapped.yMm,
    zMm: snapped.zMm,
    rotationYRad: snapped.rotationYRad,
    widthMm: spec.defaultWidthMm,
    heightMm: spec.defaultHeightMm,
    depthMm: spec.defaultDepthMm,
    attachedWallId: snapped.attachedWallId,
  };
}

/**
 * Places the currently pending catalog module or prop at the clicked `(worldXMm, worldZMm)`
 * with full wall/poteau/cabinet/2cm-electro snapping and auto-utilities.
 */
export function placePendingItemAtPoint(
  worldXMm: number,
  worldZMm: number,
  keepPending = false
): string | null {
  const ui = useUIStore.getState();
  const pending = ui.pendingPlacement;
  if (!pending) return null;

  const store = useProjectStore.getState();
  const doc = store.document;
  const pose = computePendingPlacementPose(pending, worldXMm, worldZMm);

  if (pending.kind === 'module') {
    const type: ModuleType = pending.type;
    const spec = MODULE_CATALOG_BY_TYPE[type];
    const autoUtils = ui.autoUtilitiesEnabled
      ? computeAutoUtilitiesForPlacement(doc, {
          kind: 'module',
          type,
          nameFr: spec.nameFr,
          xMm: pose.xMm,
          yMm: pose.yMm,
          zMm: pose.zMm,
          attachedWallId: pose.attachedWallId,
          colonneVariant: type === 'colonne' ? 'four' : undefined,
        })
      : [];
    const newId = store.addModuleWithUtilities(
      {
        type,
        nameFr: spec.nameFr,
        xMm: pose.xMm,
        yMm: pose.yMm,
        zMm: pose.zMm,
        rotationYRad: pose.rotationYRad,
        attachedWallId: pose.attachedWallId,
        widthMm: spec.defaultWidthMm,
        heightMm: spec.defaultHeightMm,
        depthMm: spec.defaultDepthMm,
        doorCount: spec.defaultDoorCount,
        drawerCount: spec.defaultDrawerCount,
        shelfCount: spec.defaultShelfCount,
        ledUnder: Boolean(spec.supportsLedUnder),
      },
      autoUtils
    );
    if (type === 'caisson_sous_evier') {
      const sinkSpec = PROPS_CATALOG_BY_TYPE.evier_mitigeur;
      if (sinkSpec) {
        store.addPropWithUtilities(
          {
            type: 'evier_mitigeur',
            category: sinkSpec.category,
            nameFr: sinkSpec.nameFr,
            xMm: pose.xMm,
            yMm: Math.round(pose.yMm + spec.defaultHeightMm + 38),
            zMm: pose.zMm,
            rotationYRad: pose.rotationYRad,
            attachedWallId: pose.attachedWallId,
            widthMm: Math.min(sinkSpec.defaultWidthMm, Math.max(450, spec.defaultWidthMm - 40)),
            heightMm: sinkSpec.defaultHeightMm,
            depthMm: Math.min(sinkSpec.defaultDepthMm, Math.max(400, spec.defaultDepthMm - 80)),
            colorHex: sinkSpec.defaultColorHex,
            finish: sinkSpec.defaultFinish,
          },
          []
        );
      }
    }
    ui.selectEntity(newId, 'module');
    ui.setActiveTool('select');
    if (!keepPending) ui.clearPendingPlacement();
    return newId;
  }

  const type: ScenePropType = pending.type;
  const spec = PROPS_CATALOG_BY_TYPE[type];
  const autoUtils = ui.autoUtilitiesEnabled
    ? computeAutoUtilitiesForPlacement(doc, {
        kind: 'prop',
        type,
        nameFr: spec.nameFr,
        xMm: pose.xMm,
        yMm: pose.yMm,
        zMm: pose.zMm,
        attachedWallId: pose.attachedWallId,
      })
    : [];
  const newId = store.addPropWithUtilities(
    {
      type,
      category: spec.category,
      nameFr: spec.nameFr,
      xMm: pose.xMm,
      yMm: pose.yMm,
      zMm: pose.zMm,
      rotationYRad: pose.rotationYRad,
      attachedWallId: pose.attachedWallId,
      widthMm: spec.defaultWidthMm,
      heightMm: spec.defaultHeightMm,
      depthMm: spec.defaultDepthMm,
      colorHex: spec.defaultColorHex,
      finish: spec.defaultFinish,
      lightOn: spec.supportsLight ? true : undefined,
      lightIntensity: spec.supportsLight ? 1 : undefined,
      tvSizeInches: spec.supportsTvSize ? 55 : undefined,
      tvMountMode: spec.supportsTvSize ? 'mural' : undefined,
      hoodMountMode: spec.supportsHoodMount ? 'murale' : undefined,
    },
    autoUtils
  );
  ui.selectEntity(newId, 'prop');
  ui.setActiveTool('select');
  if (!keepPending) ui.clearPendingPlacement();
  return newId;
}
