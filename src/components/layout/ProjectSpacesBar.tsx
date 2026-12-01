import { useState } from 'react';
import { Layers, Pencil, Plus, X } from 'lucide-react';
import { useProjectStore } from '@/store/useProjectStore';
import { useUIStore } from '@/store/useUIStore';
import { getSyncedProjectSpaces } from '@/utils/projectSpaces';

export function ProjectSpacesBar() {
  const doc = useProjectStore((s) => s.document);
  const addSpace = useProjectStore((s) => s.addSpace);
  const switchSpace = useProjectStore((s) => s.switchSpace);
  const renameSpace = useProjectStore((s) => s.renameSpace);
  const removeSpace = useProjectStore((s) => s.removeSpace);
  const clearSelection = useUIStore((s) => s.clearSelection);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftName, setDraftName] = useState('');

  const spaces = getSyncedProjectSpaces(doc);
  const activeId = doc.activeSpaceId ?? spaces[0].id;
  const totalModules = spaces.reduce((acc, sp) => acc + sp.modules.length, 0);

  const startRename = (id: string, currentName: string) => {
    setEditingId(id);
    setDraftName(currentName);
  };

  const commitRename = () => {
    if (editingId && draftName.trim()) {
      renameSpace(editingId, draftName.trim());
    }
    setEditingId(null);
  };

  return (
    <div
      data-testid="project-spaces-bar"
      className="flex h-9 shrink-0 items-center justify-between gap-2 border-b border-atelier-border bg-atelier-surface px-3 text-xs"
    >
      <div className="flex min-w-0 flex-1 items-center gap-1.5 overflow-x-auto">
        <span className="inline-flex shrink-0 items-center gap-1 font-medium text-atelier-subtle">
          <Layers className="h-3.5 w-3.5" />
          <span>Conceptions :</span>
        </span>

        {spaces.map((sp) => {
          const isActive = sp.id === activeId;
          const isEditing = editingId === sp.id;
          return (
            <div
              key={sp.id}
              data-testid={`space-tab-${sp.id}`}
              className={`inline-flex h-7 shrink-0 items-center gap-1.5 rounded-md border px-2 transition-colors ${
                isActive
                  ? 'border-atelier-accent bg-atelier-accent/18 font-semibold text-atelier-accent-text'
                  : 'border-atelier-border bg-atelier-panel text-atelier-muted hover:text-atelier-fg'
              }`}
            >
              {isEditing ? (
                <input
                  type="text"
                  autoFocus
                  value={draftName}
                  onChange={(e) => setDraftName(e.target.value)}
                  onBlur={commitRename}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') commitRename();
                    if (e.key === 'Escape') setEditingId(null);
                  }}
                  className="h-5 w-28 rounded border border-atelier-accent bg-atelier-bg px-1 text-xs text-atelier-fg focus:outline-none"
                />
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    if (!isActive) {
                      clearSelection();
                      switchSpace(sp.id);
                    }
                  }}
                  onDoubleClick={() => startRename(sp.id, sp.name)}
                  title="Cliquer pour ouvrir · Double-cliquer pour renommer"
                  className="inline-flex items-center gap-1.5"
                >
                  <span className="max-w-[140px] truncate">{sp.name}</span>
                  <span className="rounded bg-atelier-surface-2 px-1 text-xs text-atelier-subtle tabular-nums">
                    {sp.modules.length}
                  </span>
                </button>
              )}

              {isActive && !isEditing && (
                <button
                  type="button"
                  onClick={() => startRename(sp.id, sp.name)}
                  title="Renommer cette conception"
                  className="text-atelier-muted hover:text-atelier-fg"
                >
                  <Pencil className="h-3 w-3" />
                </button>
              )}

              {spaces.length > 1 && !isEditing && (
                <button
                  type="button"
                  onClick={() => {
                    clearSelection();
                    removeSpace(sp.id);
                  }}
                  title={`Supprimer ${sp.name}`}
                  className="text-atelier-muted hover:text-atelier-danger"
                >
                  <X className="h-3 w-3" />
                </button>
              )}
            </div>
          );
        })}

        <button
          type="button"
          data-testid="btn-add-space"
          onClick={() => {
            clearSelection();
            addSpace();
          }}
          className="inline-flex h-7 shrink-0 items-center gap-1 rounded-md border border-dashed border-atelier-accent/60 bg-atelier-accent/10 px-2 font-medium text-atelier-accent-text hover:bg-atelier-accent/20"
        >
          <Plus className="h-3.5 w-3.5" />
          <span>Nouvelle conception</span>
        </button>
      </div>

      {spaces.length > 1 && (
        <span className="hidden shrink-0 text-xs text-atelier-muted sm:inline">
          Projet unifié : {spaces.length} conceptions · {totalModules} modules (Devis & Débit
          combinés)
        </span>
      )}
    </div>
  );
}
