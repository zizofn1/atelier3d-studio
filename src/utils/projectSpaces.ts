import type { ModuleInstance, ProjectDocument, ProjectSpace } from '@/types';
import { buildRoomPresetWalls } from '@/engine/geometry';
import { generateId } from '@/utils/id';

export function snapshotActiveSpace(
  doc: ProjectDocument,
  id: string,
  name: string
): ProjectSpace {
  return {
    id,
    name,
    ceilingHeightMm: doc.ceilingHeightMm,
    floorMaterialId: doc.floorMaterialId,
    floorColorOverride: doc.floorColorOverride,
    floorGroutColor: doc.floorGroutColor,
    wallColor: doc.wallColor,
    ceilingLighting: doc.ceilingLighting,
    walls: doc.walls,
    openings: doc.openings,
    utilities: doc.utilities,
    modules: doc.modules,
    props: doc.props ?? [],
  };
}

export function applySpaceToDocument(
  doc: ProjectDocument,
  space: ProjectSpace,
  spaces: ProjectSpace[]
): ProjectDocument {
  return {
    ...doc,
    ceilingHeightMm: space.ceilingHeightMm,
    floorMaterialId: space.floorMaterialId,
    floorColorOverride: space.floorColorOverride,
    floorGroutColor: space.floorGroutColor,
    wallColor: space.wallColor,
    ceilingLighting: space.ceilingLighting,
    walls: space.walls,
    openings: space.openings,
    utilities: space.utilities,
    modules: space.modules,
    props: space.props ?? [],
    spaces,
    activeSpaceId: space.id,
  };
}

/**
 * Returns the full list of spaces with the currently active space synced to live top-level fields.
 * For legacy single-space projects (without `doc.spaces`), returns a single virtual space.
 */
export function getSyncedProjectSpaces(doc: ProjectDocument): ProjectSpace[] {
  if (!doc.spaces || doc.spaces.length === 0) {
    return [snapshotActiveSpace(doc, doc.activeSpaceId ?? 'space-1', 'Conception 1')];
  }
  const activeId = doc.activeSpaceId ?? doc.spaces[0].id;
  return doc.spaces.map((sp) =>
    sp.id === activeId ? snapshotActiveSpace(doc, sp.id, sp.name) : sp
  );
}

/**
 * Collects all modules across all conceptions in a project (live modules from active space +
 * stored modules from all other spaces) so Cutlist, Nesting, and Devis automatically treat
 * multi-conception client projects as ONE unified project.
 */
export function getAllProjectModules(doc: ProjectDocument): Array<{
  spaceId: string;
  spaceName: string;
  isMultiSpace: boolean;
  module: ModuleInstance;
}> {
  const spaces = getSyncedProjectSpaces(doc);
  const isMultiSpace = spaces.length > 1;
  const out: Array<{
    spaceId: string;
    spaceName: string;
    isMultiSpace: boolean;
    module: ModuleInstance;
  }> = [];
  for (const sp of spaces) {
    for (const mod of sp.modules) {
      out.push({
        spaceId: sp.id,
        spaceName: sp.name,
        isMultiSpace,
        module: mod,
      });
    }
  }
  return out;
}

export function createEmptyProjectSpace(
  name: string,
  baseDoc: Pick<ProjectDocument, 'ceilingHeightMm' | 'floorMaterialId' | 'wallColor'>
): ProjectSpace {
  const spaceId = generateId('space');
  const walls = buildRoomPresetWalls(
    'rect',
    3600,
    3000,
    150,
    baseDoc.ceilingHeightMm,
    'peinture-blanc-casse',
    `mur-${spaceId}`
  );
  return {
    id: spaceId,
    name,
    ceilingHeightMm: baseDoc.ceilingHeightMm,
    floorMaterialId: baseDoc.floorMaterialId,
    wallColor: baseDoc.wallColor,
    walls,
    openings: [],
    utilities: [],
    modules: [],
    props: [],
  };
}
