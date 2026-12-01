import { describe, expect, it } from 'vitest';
import { createCuisineEnLTemplate } from '@/data/templates/cuisineEnL';
import { buildProjectFilename, PROJECT_FILE_EXTENSION } from '@/persistence/jsonSerializer';
import { pauseHistory, resumeHistory, useProjectStore } from '@/store/useProjectStore';

describe('Custom .a3d extension & Undo/Redo drag snapshot', () => {
  it('génère un nom de fichier avec l’extension dédiée .a3d pour chaque projet', () => {
    expect(PROJECT_FILE_EXTENSION).toBe('.a3d');
    expect(buildProjectFilename('Cuisine en L')).toBe('cuisine-en-l.a3d');
    expect(buildProjectFilename('Dressing Sur-Mesure 2026')).toBe('dressing-sur-mesure-2026.a3d');
  });

  it('annule (Ctrl+Z) un déplacement glisser-déposer jusqu’à la position initiale exacte en 1 étape', () => {
    const tpl = createCuisineEnLTemplate();
    useProjectStore.getState().replaceDocument(tpl, { clearHistory: true });
    const mod = useProjectStore.getState().document.modules[0];
    const startX = mod.xMm;

    // First move executes while history is active (capturing pre-drag state), then pauses history
    useProjectStore.getState().updateModule(mod.id, { xMm: startX + 20 });
    pauseHistory();
    useProjectStore.getState().updateModule(mod.id, { xMm: startX + 150 });
    useProjectStore.getState().updateModule(mod.id, { xMm: startX + 300 });
    resumeHistory();

    expect(useProjectStore.getState().document.modules[0].xMm).toBe(startX + 300);
    expect(useProjectStore.temporal.getState().pastStates.length).toBe(1);

    // Single Undo must restore exact pre-drag position (startX), NOT startX + 150!
    useProjectStore.temporal.getState().undo();
    expect(useProjectStore.getState().document.modules[0].xMm).toBe(startX);

    // Single Redo must restore startX + 300
    useProjectStore.temporal.getState().redo();
    expect(useProjectStore.getState().document.modules[0].xMm).toBe(startX + 300);
  });
});
