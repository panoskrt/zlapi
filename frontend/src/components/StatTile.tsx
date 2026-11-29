import type { ReactNode } from 'react';

export function StatTile({
  label,
  value,
  unit,
  hint,
  tone = 'light',
}: {
  label: string;
  value: ReactNode;
  unit?: string;
  hint?: ReactNode;
  tone?: 'light' | 'dark';
}) {
  const box = tone === 'dark' ? 'bg-help-surface border-help-line' : 'bg-surface border-line';
  const labelColor = tone === 'dark' ? 'text-help-muted' : 'text-muted';
  return (
    <div className={`rounded-card border p-3 ${box}`}>
      <dt className={`text-xs font-medium uppercase tracking-wide ${labelColor}`}>{label}</dt>
      <dd className="mt-1 font-mono text-xl font-semibold">
        {value}
        {unit ? <span className={`ml-1 text-sm font-medium ${labelColor}`}>{unit}</span> : null}
      </dd>
      {hint ? <dd className={`mt-0.5 text-xs ${labelColor}`}>{hint}</dd> : null}
    </div>
  );
}
