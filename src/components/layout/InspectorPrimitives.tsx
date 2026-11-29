import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';
import type { DisplayUnit } from '@/types';
import { FR } from '@/i18n/fr';
import { formatDim, parseDim } from '@/utils/units';

interface DimFieldProps {
  label: string;
  valueMm: number;
  unit: DisplayUnit;
  testId?: string;
  minMm?: number;
  onCommit: (nextMm: number) => void;
}

export function DimField({
  label,
  valueMm,
  unit,
  testId,
  minMm = 10,
  onCommit,
}: DimFieldProps) {
  const [draft, setDraft] = useState(formatDim(valueMm, unit, false));
  const [invalid, setInvalid] = useState(false);
  const committedValueRef = useRef(valueMm);

  useEffect(() => {
    committedValueRef.current = valueMm;
    setDraft(formatDim(valueMm, unit, false));
    setInvalid(false);
  }, [valueMm, unit]);

  const commit = () => {
    const parsed = parseDim(draft, unit, { minMm });
    if (parsed === null) {
      setInvalid(true);
      return;
    }
    setInvalid(false);
    if (parsed !== committedValueRef.current) {
      committedValueRef.current = parsed;
      onCommit(parsed);
    }
  };

  return (
    <label className="block space-y-1 text-xs">
      <div className="flex items-center justify-between text-atelier-muted">
        <span>{label}</span>
        <span className="text-atelier-subtle">{unit}</span>
      </div>
      <input
        type="text"
        data-testid={testId}
        value={draft}
        onChange={(event) => {
          setDraft(event.target.value);
          setInvalid(false);
        }}
        onBlur={commit}
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            commit();
            (event.target as HTMLInputElement).blur();
          }
        }}
        className={`h-9 w-full rounded-md border bg-atelier-surface-2 px-2 text-atelier-fg tabular-nums focus:outline-none ${
          invalid
            ? 'border-red-500 focus:border-red-400'
            : 'border-atelier-border focus:border-atelier-accent'
        }`}
      />
      {invalid && <span className="text-xs text-atelier-danger">{FR.inspector.invalidDimension}</span>}
    </label>
  );
}

export function InspectorSection({
  titleFr,
  defaultOpen = true,
  children,
}: {
  titleFr: string;
  defaultOpen?: boolean;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <section className="rounded-lg border border-atelier-border bg-atelier-surface-2">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        className="flex w-full items-center justify-between px-2.5 py-2 text-left text-xs font-semibold text-atelier-fg hover:bg-atelier-surface"
      >
        <span>{titleFr}</span>
        {open ? (
          <ChevronDown className="h-4 w-4 text-atelier-muted" />
        ) : (
          <ChevronRight className="h-4 w-4 text-atelier-muted" />
        )}
      </button>
      {open && <div className="space-y-3 border-t border-atelier-border p-2.5">{children}</div>}
    </section>
  );
}
