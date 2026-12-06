import { Link } from 'react-router-dom';
import type { InsightDetailRow, InsightSummary, SavedInsight } from '../../types';
import { formatCurrency } from '../../utils/calculations';
import { moduleLabel } from '../../utils/insightQuery';

interface SavedInsightCardProps {
  saved: SavedInsight;
  summary: InsightSummary | null;
  rows: InsightDetailRow[];
  selected?: boolean;
  onSelect?: () => void;
  onDelete?: () => void;
  to?: string;
}

function hoursLabel(hours: number): string {
  return `${hours.toFixed(hours % 1 === 0 ? 0 : 1)}h`;
}

function figureText(saved: SavedInsight, summary: InsightSummary): { value: string; hint: string } {
  if (saved.module === 'rates') {
    return {
      value: formatCurrency(summary.rates.billed),
      hint: `On an invoice ${formatCurrency(summary.rates.invoicedBilled)} · still open ${formatCurrency(summary.rates.openBilled)}`,
    };
  }
  if (saved.module === 'open') {
    const count =
      saved.bucket === 'tasks'
        ? summary.openWork.openTasks
        : saved.bucket === 'paused'
          ? summary.openWork.pausedProjects
          : summary.openWork.activeProjects;
    return { value: String(count), hint: moduleLabel(saved.module, saved.bucket) };
  }
  if (saved.bucket && saved.bucket !== 'headline') {
    const bucket = summary.unbilled.buckets.find((item) => item.id === saved.bucket);
    return {
      value: formatCurrency(bucket?.amount || 0),
      hint: bucket ? `${hoursLabel(bucket.hours)} · ${bucket.projectCount} projects` : '',
    };
  }
  return {
    value: formatCurrency(summary.unbilled.headline.amount),
    hint: `${hoursLabel(summary.unbilled.headline.hours)} · ${summary.unbilled.headline.projectCount} projects`,
  };
}

function Bar({ label, value, max, tone }: { label: string; value: number; max: number; tone: string }) {
  const width = Math.max(0, Math.min(100, max > 0 ? (value / max) * 100 : 0));
  return (
    <div className="flex items-center gap-2">
      <span className="w-28 shrink-0 truncate text-[11px] text-[var(--admin-text-3)]" title={label}>
        {label}
      </span>
      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-gray-100">
        <div className={`h-full rounded-full ${tone}`} style={{ width: `${width}%` }} />
      </div>
      <span className="w-20 shrink-0 text-right text-[11px] tabular-nums text-[var(--admin-text-2)]">
        {formatCurrency(value)}
      </span>
    </div>
  );
}

function Comparison({ saved, summary }: { saved: SavedInsight; summary: InsightSummary }) {
  if (saved.module === 'rates') {
    const slices = [
      ['Hourly', summary.rates.mix.hourly.billed, 'bg-primary-500'],
      ['Fixed', summary.rates.mix.fixed.billed, 'bg-primary-300'],
      ['Retainer', summary.rates.mix.retainer.billed, 'bg-amber-400'],
      ['Lines', summary.rates.mix.line.billed, 'bg-gray-400'],
    ] as const;
    const max = Math.max(...slices.map((slice) => slice[1]), 1);
    return (
      <div className="mt-3 space-y-1.5">
        {slices.map(([label, value, tone]) => (
          <Bar key={label} label={label} value={value} max={max} tone={tone} />
        ))}
      </div>
    );
  }
  if (saved.module === 'open') {
    const max = Math.max(
      summary.openWork.activeProjects,
      summary.openWork.openTasks,
      summary.openWork.pausedProjects,
      1
    );
    return (
      <div className="mt-3 space-y-1.5">
        <CountBar label="Active" value={summary.openWork.activeProjects} max={max} />
        <CountBar label="Tasks" value={summary.openWork.openTasks} max={max} />
        <CountBar label="Paused" value={summary.openWork.pausedProjects} max={max} />
      </div>
    );
  }
  const buckets =
    saved.bucket && saved.bucket !== 'headline'
      ? summary.unbilled.buckets.filter((bucket) => bucket.id === saved.bucket)
      : summary.unbilled.buckets.filter((bucket) => bucket.inHeadline);
  const max = Math.max(...buckets.map((bucket) => bucket.amount), 1);
  return (
    <div className="mt-3 space-y-1.5">
      {buckets.map((bucket) => (
        <Bar key={bucket.id} label={bucket.label} value={bucket.amount} max={max} tone="bg-primary-500" />
      ))}
    </div>
  );
}

function CountBar({ label, value, max }: { label: string; value: number; max: number }) {
  const width = Math.max(0, Math.min(100, (value / max) * 100));
  return (
    <div className="flex items-center gap-2">
      <span className="w-16 shrink-0 text-[11px] text-[var(--admin-text-3)]">{label}</span>
      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-gray-100">
        <div className="h-full rounded-full bg-primary-500" style={{ width: `${width}%` }} />
      </div>
      <span className="w-8 text-right text-[11px] tabular-nums">{value}</span>
    </div>
  );
}

function rowValue(saved: SavedInsight, row: InsightDetailRow): string {
  if (saved.module === 'open') return String(row.openTaskCount);
  if (saved.module === 'rates') return formatCurrency(row.billed);
  return formatCurrency(row.billed);
}

export function SavedInsightCard({
  saved,
  summary,
  rows,
  selected,
  onSelect,
  onDelete,
  to,
}: SavedInsightCardProps) {
  const figure = summary ? figureText(saved, summary) : null;
  const body = (
    <>
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="text-sm font-semibold text-[var(--admin-text)]">{saved.name}</p>
          <p className="text-[11px] uppercase tracking-wide text-[var(--admin-text-3)]">
            {moduleLabel(saved.module, saved.bucket)}
            {saved.pinnedProjectId ? ' · On project' : ''}
          </p>
        </div>
        {onDelete && (
          <button
            type="button"
            className="text-xs text-[var(--admin-text-3)] hover:text-red-700"
            onClick={(event) => {
              event.preventDefault();
              event.stopPropagation();
              onDelete();
            }}
          >
            Remove
          </button>
        )}
      </div>
      {!summary ? (
        <p className="mt-3 text-sm text-[var(--admin-text-3)]">Loading…</p>
      ) : saved.presentation === 'list' ? (
        <ul className="mt-3 space-y-1">
          {rows.slice(0, 5).map((row) => (
            <li
              key={`${row.projectId || row.projectTitle}-${row.bucket || ''}-${row.invoiceId || ''}`}
              className="flex items-baseline justify-between gap-3 text-sm"
            >
              <span className="truncate">
                {row.projectTitle}
                {saved.module === 'rates' && row.billing ? (
                  <span className="text-[11px] text-[var(--admin-text-3)]"> · {row.billing}</span>
                ) : null}
              </span>
              <span className="shrink-0 tabular-nums text-[var(--admin-text-2)]">
                {rowValue(saved, row)}
              </span>
            </li>
          ))}
          {rows.length === 0 && (
            <li className="text-sm text-[var(--admin-text-3)]">Nothing in this view.</li>
          )}
        </ul>
      ) : (
        <>
          <p className="mt-2 text-2xl font-semibold tabular-nums text-[var(--admin-text)]">
            {figure?.value}
          </p>
          {saved.presentation === 'figure' && figure?.hint && (
            <p className="text-xs text-[var(--admin-text-3)]">{figure.hint}</p>
          )}
          {saved.presentation === 'comparison' && <Comparison saved={saved} summary={summary} />}
        </>
      )}
    </>
  );

  const className = `card block w-full !p-4 text-left ${
    selected ? 'ring-2 ring-primary-200' : ''
  }`;

  if (to) {
    return (
      <Link to={to} className={className}>
        {body}
      </Link>
    );
  }

  return (
    <button type="button" className={className} onClick={onSelect}>
      {body}
    </button>
  );
}
