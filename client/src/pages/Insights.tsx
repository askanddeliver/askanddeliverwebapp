import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { AdminPageHeader } from '../components/admin/AdminPageHeader';
import { SavedInsightCard } from '../components/insights/SavedInsightCard';
import { clientsApi, insightsApi, projectsApi } from '../services/api';
import type {
  Client,
  InsightDetail,
  InsightDetailRow,
  InsightPeriodPreset,
  InsightPresentation,
  InsightSummary,
  Project,
  SavedInsight,
} from '../types';
import { formatCurrency } from '../utils/calculations';
import {
  insightRangeQuery,
  savedDetailBucket,
  savedInsightParams,
  thisYearRange,
} from '../utils/insightQuery';

type Period = InsightPeriodPreset;
type ModuleId = 'unbilled' | 'rates' | 'open';

function hoursLabel(hours: number): string {
  return `${hours.toFixed(hours % 1 === 0 ? 0 : 1)}h`;
}

function Insights() {
  const [searchParams, setSearchParams] = useSearchParams();
  const period = (searchParams.get('period') as Period) || 'year';
  const module = (searchParams.get('module') as ModuleId) || null;
  const bucket = searchParams.get('bucket');
  const customStart = searchParams.get('start') || thisYearRange().start;
  const customEnd = searchParams.get('end') || thisYearRange().end;
  const scopeClients = searchParams.get('clients') || '';
  const scopeProjects = searchParams.get('projects') || '';
  const savedId = searchParams.get('saved') || '';

  const [summary, setSummary] = useState<InsightSummary | null>(null);
  const [detail, setDetail] = useState<InsightDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [detailLoading, setDetailLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [relinking, setRelinking] = useState<string | null>(null);
  const [saved, setSaved] = useState<SavedInsight[]>([]);
  const [savedCards, setSavedCards] = useState<
    Record<string, { summary: InsightSummary | null; rows: InsightDetailRow[] }>
  >({});
  const [saveOpen, setSaveOpen] = useState(false);
  const [saveName, setSaveName] = useState('');
  const [savePresentation, setSavePresentation] = useState<InsightPresentation>('figure');
  const [saveClientIds, setSaveClientIds] = useState<string[]>([]);
  const [saveProjectIds, setSaveProjectIds] = useState<string[]>([]);
  const [savePin, setSavePin] = useState(false);
  const [clients, setClients] = useState<Client[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [saving, setSaving] = useState(false);

  const query = useMemo(
    () => insightRangeQuery(period === 'custom' || period === 'all' ? period : 'year', customStart, customEnd),
    [period, customStart, customEnd]
  );

  const loadSaved = useCallback(async () => {
    try {
      const res = await insightsApi.listSaved();
      const list = res.data || [];
      setSaved(list);
      const cards = await Promise.all(
        list.map(async (item) => {
          const params = savedInsightParams(item);
          const [summaryRes, detailRes] = await Promise.all([
            insightsApi.getSummary(params),
            item.presentation === 'list'
              ? insightsApi.getDetail({
                  module: item.module,
                  ...(savedDetailBucket(item) ? { bucket: savedDetailBucket(item) } : {}),
                  ...params,
                })
              : Promise.resolve(null),
          ]);
          return {
            id: item._id,
            summary: summaryRes.data,
            rows: detailRes?.data.rows || [],
          };
        })
      );
      setSavedCards(
        Object.fromEntries(cards.map((card) => [card.id, { summary: card.summary, rows: card.rows }]))
      );
    } catch (err) {
      console.error(err);
    }
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const summaryRes = await insightsApi.getSummary(query);
      setSummary(summaryRes.data);
      if (module) {
        setDetailLoading(true);
        const detailRes = await insightsApi.getDetail({
          module,
          ...(bucket ? { bucket } : {}),
          ...query,
          ...(scopeClients ? { clientIds: scopeClients } : {}),
          ...(scopeProjects ? { projectIds: scopeProjects } : {}),
        });
        setDetail(detailRes.data);
      } else {
        setDetail(null);
      }
    } catch (err) {
      console.error(err);
      setError('Unable to load insights');
    } finally {
      setLoading(false);
      setDetailLoading(false);
    }
  }, [query, module, bucket, scopeClients, scopeProjects]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    loadSaved();
  }, [loadSaved]);

  const setPeriod = (next: Period) => {
    const params = new URLSearchParams(searchParams);
    params.set('period', next);
    if (next === 'custom') {
      params.set('start', customStart);
      params.set('end', customEnd);
    } else {
      params.delete('start');
      params.delete('end');
    }
    setSearchParams(params);
  };

  const setCustomDate = (key: 'start' | 'end', value: string) => {
    const params = new URLSearchParams(searchParams);
    params.set('period', 'custom');
    params.set('start', key === 'start' ? value : customStart);
    params.set('end', key === 'end' ? value : customEnd);
    setSearchParams(params);
  };

  const select = (nextModule: ModuleId, nextBucket?: string) => {
    const params = new URLSearchParams(searchParams);
    params.set('module', nextModule);
    if (nextBucket) params.set('bucket', nextBucket);
    else params.delete('bucket');
    if (!params.get('period')) params.set('period', 'year');
    params.delete('saved');
    params.delete('clients');
    params.delete('projects');
    setSearchParams(params);
  };

  const openSaved = (item: SavedInsight) => {
    const params = new URLSearchParams(searchParams);
    params.set('saved', item._id);
    params.set('module', item.module);
    params.set('period', item.period);
    const detailBucket = savedDetailBucket(item);
    if (detailBucket) params.set('bucket', detailBucket);
    else params.delete('bucket');
    if (item.period === 'custom') {
      params.set('start', item.startDate);
      params.set('end', item.endDate);
    } else {
      params.delete('start');
      params.delete('end');
    }
    if (item.clientIds.length > 0) params.set('clients', item.clientIds.join(','));
    else params.delete('clients');
    if (item.projectIds.length > 0) params.set('projects', item.projectIds.join(','));
    else params.delete('projects');
    setSearchParams(params);
  };

  const openSaveForm = async () => {
    setSaveOpen(true);
    setSaveName('');
    setSavePresentation('figure');
    setSaveClientIds(scopeClients ? scopeClients.split(',') : []);
    setSaveProjectIds(scopeProjects ? scopeProjects.split(',') : []);
    setSavePin(false);
    if (clients.length === 0) {
      const [clientRes, projectRes] = await Promise.all([
        clientsApi.getAll(),
        projectsApi.getAll({ status: 'ALL' }),
      ]);
      setClients(clientRes.data || []);
      setProjects(projectRes.data || []);
    }
  };

  const toggleId = (list: string[], id: string, setList: (next: string[]) => void) => {
    setList(list.includes(id) ? list.filter((item) => item !== id) : [...list, id]);
    if (savePin) setSavePin(false);
  };

  const saveView = async () => {
    if (!module || !saveName.trim()) return;
    setSaving(true);
    setError(null);
    try {
      const pinProject = savePin && saveProjectIds.length === 1 ? saveProjectIds[0] : null;
      await insightsApi.createSaved({
        name: saveName.trim(),
        module,
        bucket: bucket && bucket !== 'headline' && module !== 'rates' ? bucket : module === 'open' ? bucket || 'active' : '',
        period: period === 'custom' || period === 'all' ? period : 'year',
        startDate: period === 'custom' ? customStart : '',
        endDate: period === 'custom' ? customEnd : '',
        presentation: savePresentation,
        clientIds: saveClientIds,
        projectIds: saveProjectIds,
        pinnedProjectId: pinProject,
      });
      setSaveOpen(false);
      await loadSaved();
    } catch (err) {
      console.error(err);
      setError('Unable to save this view');
    } finally {
      setSaving(false);
    }
  };

  const removeSaved = async (item: SavedInsight) => {
    if (!window.confirm(`Remove “${item.name}”? The underlying time stays.`)) return;
    try {
      await insightsApi.deleteSaved(item._id);
      if (savedId === item._id) select(item.module, savedDetailBucket(item));
      await loadSaved();
    } catch (err) {
      console.error(err);
      setError('Unable to remove that module');
    }
  };

  const restoreLinks = async (row: InsightDetailRow) => {
    if (!row.invoiceId || !row.invoiceNumber) return;
    const ok = window.confirm(
      `Restore time links on ${row.invoiceNumber}? Invoice totals stay the same.`
    );
    if (!ok) return;
    setRelinking(row.invoiceId);
    try {
      await insightsApi.relink(row.invoiceId);
      await load();
    } catch (err) {
      console.error(err);
      setError('Unable to restore links');
    } finally {
      setRelinking(null);
    }
  };

  const selectedUnbilled = module === 'unbilled' ? bucket || 'headline' : null;
  const selectedOpen = module === 'open' ? bucket || 'active' : null;

  return (
    <div className="w-full">
      <AdminPageHeader
        title="Insights"
        subtitle="What you charge across hourly, fixed, retainer, and line items, plus the unbilled gap and open jobs. Click a figure to see the projects behind it."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <PeriodButton active={period === 'year'} onClick={() => setPeriod('year')}>
              This year
            </PeriodButton>
            <PeriodButton active={period === 'all'} onClick={() => setPeriod('all')}>
              All time
            </PeriodButton>
            <PeriodButton active={period === 'custom'} onClick={() => setPeriod('custom')}>
              Custom
            </PeriodButton>
            <button
              type="button"
              className="btn-outline px-3 py-1.5 text-sm"
              disabled={!module}
              onClick={() => void openSaveForm()}
            >
              Save this view
            </button>
            {period === 'custom' && (
              <>
                <input
                  type="date"
                  className="input w-auto py-1.5 text-sm"
                  value={customStart}
                  onChange={(e) => setCustomDate('start', e.target.value)}
                />
                <input
                  type="date"
                  className="input w-auto py-1.5 text-sm"
                  value={customEnd}
                  onChange={(e) => setCustomDate('end', e.target.value)}
                />
              </>
            )}
          </div>
        }
      />

      {error && (
        <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
          <button type="button" onClick={load} className="ml-3 underline">
            Retry
          </button>
        </div>
      )}

      {saveOpen && module && (
        <section className="card mb-4 !p-4">
          <h2 className="text-sm font-semibold text-[var(--admin-text)]">Save this view</h2>
          <p className="mt-1 text-xs text-[var(--admin-text-3)]">
            Keeps this figure, the current period, and any clients or projects you limit it to.
            Pinning one project shows the module on that project page.
          </p>
          <div className="mt-3 flex flex-wrap items-end gap-3">
            <label className="block text-sm">
              <span className="mb-1 block text-xs text-[var(--admin-text-3)]">Name</span>
              <input
                className="input py-1.5 text-sm"
                value={saveName}
                onChange={(e) => setSaveName(e.target.value)}
                placeholder="Battle unbilled"
              />
            </label>
            <label className="block text-sm">
              <span className="mb-1 block text-xs text-[var(--admin-text-3)]">Presentation</span>
              <select
                className="input py-1.5 text-sm"
                value={savePresentation}
                onChange={(e) => setSavePresentation(e.target.value as InsightPresentation)}
              >
                <option value="figure">Figure</option>
                <option value="comparison">Comparison</option>
                <option value="list">List</option>
              </select>
            </label>
          </div>
          <div className="mt-3 grid gap-3 md:grid-cols-2">
            <fieldset className="max-h-36 overflow-y-auto rounded-lg border border-gray-200 p-2">
              <legend className="px-1 text-xs text-[var(--admin-text-3)]">Clients</legend>
              {clients
                .filter((client) => client.isInternal !== true)
                .map((client) => (
                  <label key={client._id} className="flex items-center gap-2 py-0.5 text-sm">
                    <input
                      type="checkbox"
                      checked={saveClientIds.includes(client._id)}
                      onChange={() => toggleId(saveClientIds, client._id, setSaveClientIds)}
                    />
                    {client.company || client.name}
                  </label>
                ))}
            </fieldset>
            <fieldset className="max-h-36 overflow-y-auto rounded-lg border border-gray-200 p-2">
              <legend className="px-1 text-xs text-[var(--admin-text-3)]">Projects</legend>
              {projects
                .filter((project) => project.status !== 'ARCHIVED')
                .map((project) => (
                  <label key={project._id} className="flex items-center gap-2 py-0.5 text-sm">
                    <input
                      type="checkbox"
                      checked={saveProjectIds.includes(project._id)}
                      onChange={() => toggleId(saveProjectIds, project._id, setSaveProjectIds)}
                    />
                    {project.title}
                  </label>
                ))}
            </fieldset>
          </div>
          <label className="mt-3 flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={savePin && saveProjectIds.length === 1}
              disabled={saveProjectIds.length !== 1}
              onChange={(e) => setSavePin(e.target.checked)}
            />
            Show on that project’s page
          </label>
          <div className="mt-3 flex gap-2">
            <button
              type="button"
              className="btn-primary px-3 py-1.5 text-sm"
              disabled={saving || !saveName.trim()}
              onClick={() => void saveView()}
            >
              {saving ? 'Saving…' : 'Save module'}
            </button>
            <button type="button" className="btn-secondary px-3 py-1.5 text-sm" onClick={() => setSaveOpen(false)}>
              Cancel
            </button>
          </div>
        </section>
      )}

      {saved.length > 0 && (
        <div className="mb-4 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {saved.map((item) => (
            <SavedInsightCard
              key={item._id}
              saved={item}
              summary={savedCards[item._id]?.summary || null}
              rows={savedCards[item._id]?.rows || []}
              selected={savedId === item._id}
              onSelect={() => openSaved(item)}
              onDelete={() => void removeSaved(item)}
            />
          ))}
        </div>
      )}

      {loading && !summary ? (
        <div className="flex h-40 items-center justify-center">
          <div className="h-8 w-8 animate-spin rounded-full border-4 border-primary-200 border-t-primary-600" />
        </div>
      ) : summary ? (
        <>
          <RatesCard
            summary={summary}
            selected={module === 'rates'}
            onSelect={() => select('rates')}
          />
          <div className="grid gap-4 lg:grid-cols-2">
            <UnbilledCard
              summary={summary}
              selectedBucket={selectedUnbilled}
              onSelect={(next) => select('unbilled', next)}
            />
            <OpenCard
              summary={summary}
              selectedBucket={selectedOpen}
              onSelect={(next) => select('open', next)}
            />
          </div>

          {module && (
            <DetailTable
              module={module}
              detail={detail}
              loading={detailLoading}
              relinking={relinking}
              onRelink={restoreLinks}
            />
          )}
        </>
      ) : null}
    </div>
  );
}

function PeriodButton({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`rounded-lg px-3 py-1.5 text-sm font-medium ${
        active
          ? 'bg-primary-600 text-white'
          : 'border border-gray-200 bg-white text-[var(--admin-text-2)] hover:bg-gray-50'
      }`}
    >
      {children}
    </button>
  );
}

function UnbilledCard({
  summary,
  selectedBucket,
  onSelect,
}: {
  summary: InsightSummary;
  selectedBucket: string | null;
  onSelect: (bucket: string) => void;
}) {
  const { headline, buckets, heldOut } = summary.unbilled;
  const gap = buckets.filter((bucket) => bucket.inHeadline);
  const beside = buckets.filter((bucket) => !bucket.inHeadline);
  const held =
    heldOut.retainerHours > 0 || heldOut.fixedPriceHours > 0
      ? [
          heldOut.retainerHours > 0 ? `${hoursLabel(heldOut.retainerHours)} on retainers` : null,
          heldOut.fixedPriceHours > 0
            ? `${hoursLabel(heldOut.fixedPriceHours)} on fixed-price projects`
            : null,
        ]
          .filter(Boolean)
          .join(' and ')
      : null;

  return (
    <section
      className={`card flex flex-col gap-3 !p-4 ${
        selectedBucket ? 'ring-2 ring-primary-200' : ''
      }`}
    >
      <button type="button" className="text-left" onClick={() => onSelect('headline')}>
        <p className="text-xs font-medium uppercase tracking-wide text-[var(--admin-text-3)]">
          Unbilled work
        </p>
        <p className="mt-1 text-2xl font-semibold text-[var(--admin-text)]">
          {formatCurrency(headline.amount)}
        </p>
        <p className="text-sm text-[var(--admin-text-2)]">
          {hoursLabel(headline.hours)} · {headline.projectCount} project
          {headline.projectCount === 1 ? '' : 's'}
        </p>
      </button>
      <div className="space-y-1">
        {gap.map((item) => (
          <BucketRow
            key={item.id}
            label={item.label}
            amount={item.amount}
            hours={item.hours}
            active={selectedBucket === item.id}
            onClick={() => onSelect(item.id)}
          />
        ))}
      </div>
      <div className="space-y-1 border-t border-gray-100 pt-2">
        <p className="px-2 text-[11px] uppercase tracking-wide text-[var(--admin-text-3)]">
          Already on an invoice
        </p>
        {beside.map((item) => (
          <BucketRow
            key={item.id}
            label={item.label}
            amount={item.amount}
            hours={item.hours}
            active={selectedBucket === item.id}
            onClick={() => onSelect(item.id)}
          />
        ))}
      </div>
      {held && (
        <p className="text-xs text-[var(--admin-text-3)]">
          {held} stay as hours in this gap. Their fees are included in List, billed, and earned.
        </p>
      )}
    </section>
  );
}

function BucketRow({
  label,
  amount,
  hours,
  active,
  onClick,
}: {
  label: string;
  amount: number;
  hours: number;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`flex w-full items-baseline justify-between gap-3 rounded-lg px-2 py-1.5 text-left text-sm ${
        active ? 'bg-primary-50 text-primary-800' : 'hover:bg-gray-50'
      }`}
    >
      <span>{label}</span>
      <span className="shrink-0 tabular-nums text-[var(--admin-text-2)]">
        {formatCurrency(amount)}
        {hours > 0 ? ` · ${hoursLabel(hours)}` : ''}
      </span>
    </button>
  );
}

function RatesCard({
  summary,
  selected,
  onSelect,
}: {
  summary: InsightSummary;
  selected: boolean;
  onSelect: () => void;
}) {
  const { list, billed, earned, discount, margin, hours, invoicedBilled, openBilled, mix } = summary.rates;
  const slices = [
    { label: 'Hourly', slice: mix.hourly, tone: 'bg-primary-500' },
    { label: 'Fixed', slice: mix.fixed, tone: 'bg-primary-300' },
    { label: 'Retainer', slice: mix.retainer, tone: 'bg-amber-400' },
    { label: 'Lines', slice: mix.line, tone: 'bg-gray-400' },
  ];
  const max = Math.max(...slices.map((item) => item.slice.billed), 1);
  return (
    <section className={`card mb-4 !p-4 ${selected ? 'ring-2 ring-primary-200' : ''}`}>
      <button type="button" className="w-full text-left" onClick={onSelect}>
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-xs font-medium uppercase tracking-wide text-[var(--admin-text-3)]">
              All billing
            </p>
            <p className="mt-1 text-2xl font-semibold tabular-nums text-[var(--admin-text)]">
              {formatCurrency(billed)}
            </p>
            <p className="text-sm text-[var(--admin-text-2)]">Billed · {hoursLabel(hours)}</p>
          </div>
          <div className="grid grid-cols-2 gap-x-6 gap-y-2 sm:grid-cols-4">
            <Figure label="List" value={list} />
            <Figure label="Earned" value={earned} />
            <Figure label="On an invoice" value={invoicedBilled} />
            <Figure label="Still open" value={openBilled} />
          </div>
        </div>
        <div className="mt-4 grid gap-2 md:grid-cols-2">
          {slices.map((item) => (
            <MixBar
              key={item.label}
              label={item.label}
              billed={item.slice.billed}
              list={item.slice.list}
              hours={item.slice.hours}
              max={max}
              tone={item.tone}
            />
          ))}
        </div>
        <p className="mt-3 text-xs text-[var(--admin-text-3)]">
          List minus billed {formatCurrency(discount)} · Margin {formatCurrency(margin)}
        </p>
      </button>
    </section>
  );
}

function Figure({ label, value }: { label: string; value: number }) {
  return (
    <div>
      <p className="text-[11px] uppercase tracking-wide text-[var(--admin-text-3)]">{label}</p>
      <p className="text-sm font-semibold tabular-nums text-[var(--admin-text)]">{formatCurrency(value)}</p>
    </div>
  );
}

function MixBar({
  label,
  billed,
  list,
  hours,
  max,
  tone,
}: {
  label: string;
  billed: number;
  list: number;
  hours: number;
  max: number;
  tone: string;
}) {
  const width = Math.max(0, Math.min(100, (billed / max) * 100));
  return (
    <div>
      <div className="flex items-baseline justify-between gap-3 text-sm">
        <span className="text-[var(--admin-text-2)]">{label}</span>
        <span className="tabular-nums text-[var(--admin-text)]">{formatCurrency(billed)}</span>
      </div>
      <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-gray-100">
        <div className={`h-full rounded-full ${tone}`} style={{ width: `${width}%` }} />
      </div>
      <p className="mt-1 text-[11px] text-[var(--admin-text-3)]">
        List {formatCurrency(list)}
        {hours > 0 ? ` · ${hoursLabel(hours)}` : ''}
      </p>
    </div>
  );
}

function OpenCard({
  summary,
  selectedBucket,
  onSelect,
}: {
  summary: InsightSummary;
  selectedBucket: string | null;
  onSelect: (bucket: string) => void;
}) {
  const { activeProjects, openTasks, pausedProjects } = summary.openWork;
  return (
    <section
      className={`card flex flex-col gap-2 !p-4 ${selectedBucket ? 'ring-2 ring-primary-200' : ''}`}
    >
      <p className="text-xs font-medium uppercase tracking-wide text-[var(--admin-text-3)]">
        Open work
      </p>
      <OpenStat
        label="Active projects"
        value={String(activeProjects)}
        active={selectedBucket === 'active'}
        onClick={() => onSelect('active')}
      />
      <OpenStat
        label="Open tasks"
        value={String(openTasks)}
        active={selectedBucket === 'tasks'}
        onClick={() => onSelect('tasks')}
      />
      <OpenStat
        label="Paused projects"
        value={String(pausedProjects)}
        active={selectedBucket === 'paused'}
        onClick={() => onSelect('paused')}
      />
      <p className="text-xs text-[var(--admin-text-3)]">
        Internal clients and projects left out of Insights are not included.
      </p>
    </section>
  );
}

function OpenStat({
  label,
  value,
  active,
  onClick,
}: {
  label: string;
  value: string;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`flex items-baseline justify-between rounded-lg px-2 py-2 text-left ${
        active ? 'bg-primary-50' : 'hover:bg-gray-50'
      }`}
    >
      <span className="text-sm text-[var(--admin-text-2)]">{label}</span>
      <span className="text-xl font-semibold tabular-nums text-[var(--admin-text)]">{value}</span>
    </button>
  );
}

function DetailTable({
  module,
  detail,
  loading,
  relinking,
  onRelink,
}: {
  module: ModuleId;
  detail: InsightDetail | null;
  loading: boolean;
  relinking: string | null;
  onRelink: (row: InsightDetailRow) => void;
}) {
  const title =
    module === 'rates'
      ? 'Projects'
      : module === 'open'
        ? detail?.bucket === 'paused'
          ? 'Paused projects'
          : detail?.bucket === 'tasks'
            ? 'Projects with open tasks'
            : 'Active projects'
        : detail?.bucket === 'headline' || !detail?.bucket
          ? 'Unbilled projects'
          : 'Projects in this bucket';

  return (
    <section className="card mt-4 overflow-hidden !p-0">
      <div className="flex items-center justify-between border-b border-gray-100 px-4 py-3">
        <h2 className="text-sm font-semibold text-[var(--admin-text)]">{title}</h2>
        {loading && <span className="text-xs text-[var(--admin-text-3)]">Loading…</span>}
      </div>
      {!detail || detail.rows.length === 0 ? (
        <p className="px-4 py-8 text-sm text-[var(--admin-text-3)]">Nothing in this view.</p>
      ) : (
        <RateTable detail={detail} module={module} relinking={relinking} onRelink={onRelink} />
      )}
    </section>
  );
}

function RateTable({
  detail,
  module,
  relinking,
  onRelink,
}: {
  detail: InsightDetail;
  module: ModuleId;
  relinking: string | null;
  onRelink: (row: InsightDetailRow) => void;
}) {
  const rateTotals =
    module === 'rates'
      ? detail.rows.reduce(
          (sum, row) => ({
            hours: sum.hours + row.hours,
            list: sum.list + row.list,
            discount: sum.discount + row.discount,
            billed: sum.billed + row.billed,
            invoicedBilled: sum.invoicedBilled + row.invoicedBilled,
            openBilled: sum.openBilled + row.openBilled,
            earned: sum.earned + row.earned,
          }),
          {
            hours: 0,
            list: 0,
            discount: 0,
            billed: 0,
            invoicedBilled: 0,
            openBilled: 0,
            earned: 0,
          }
        )
      : null;

  return (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-left text-sm">
            <thead className="text-xs uppercase tracking-wide text-[var(--admin-text-3)]">
              <tr>
                <th className="px-4 py-2 font-medium">Project</th>
                <th className="px-3 py-2 font-medium">Client</th>
                {module === 'open' ? (
                  <>
                    <th className="px-3 py-2 font-medium">Status</th>
                    <th className="px-3 py-2 text-right font-medium">Open tasks</th>
                  </>
                ) : module === 'rates' ? (
                  <>
                    <th className="px-3 py-2 font-medium">Billing</th>
                    <th className="px-3 py-2 text-right font-medium">Hours</th>
                    <th className="px-3 py-2 text-right font-medium">List</th>
                    <th className="px-3 py-2 text-right font-medium">Below list</th>
                    <th className="px-3 py-2 text-right font-medium">Billed</th>
                    <th className="px-3 py-2 text-right font-medium">Invoiced</th>
                    <th className="px-3 py-2 text-right font-medium">Still open</th>
                    <th className="px-3 py-2 text-right font-medium">Earned</th>
                  </>
                ) : (
                  <>
                    <th className="px-3 py-2 text-right font-medium">Hours</th>
                    <th className="px-3 py-2 text-right font-medium">Billed</th>
                    <th className="px-3 py-2 font-medium">Bucket</th>
                    <th className="px-3 py-2 font-medium">Invoice</th>
                  </>
                )}
              </tr>
            </thead>
            <tbody>
              {detail.rows.map((row) => (
                <tr
                  key={`${row.projectId || row.projectTitle}-${row.bucket || ''}-${row.invoiceId || ''}`}
                  className="border-t border-gray-100"
                >
                  <td className="px-4 py-2.5">
                    {row.projectId ? (
                      <Link to={`/projects/${row.projectId}`} className="link font-medium">
                        {row.projectTitle}
                      </Link>
                    ) : (
                      <span className="font-medium">{row.projectTitle}</span>
                    )}
                  </td>
                  <td className="px-3 py-2.5 text-[var(--admin-text-2)]">{row.clientName}</td>
                  {module === 'open' ? (
                    <>
                      <td className="px-3 py-2.5">{row.status || '—'}</td>
                      <td className="px-3 py-2.5 text-right tabular-nums">{row.openTaskCount}</td>
                    </>
                  ) : module === 'rates' ? (
                    <>
                      <td className="px-3 py-2.5 text-[var(--admin-text-2)]">{row.billing || '—'}</td>
                      <td className="px-3 py-2.5 text-right tabular-nums">{hoursLabel(row.hours)}</td>
                      <td className="px-3 py-2.5 text-right tabular-nums">{formatCurrency(row.list)}</td>
                      <td className="px-3 py-2.5 text-right tabular-nums">
                        {formatCurrency(row.discount)}
                      </td>
                      <td className="px-3 py-2.5 text-right tabular-nums">{formatCurrency(row.billed)}</td>
                      <td className="px-3 py-2.5 text-right tabular-nums">
                        {formatCurrency(row.invoicedBilled)}
                      </td>
                      <td className="px-3 py-2.5 text-right tabular-nums">
                        {formatCurrency(row.openBilled)}
                      </td>
                      <td className="px-3 py-2.5 text-right tabular-nums">{formatCurrency(row.earned)}</td>
                    </>
                  ) : (
                    <>
                      <td className="px-3 py-2.5 text-right tabular-nums">{hoursLabel(row.hours)}</td>
                      <td className="px-3 py-2.5 text-right tabular-nums">{formatCurrency(row.billed)}</td>
                      <td className="px-3 py-2.5 text-[var(--admin-text-2)]">
                        {bucketLabel(row.bucket)}
                      </td>
                      <td className="px-3 py-2.5">
                        {row.invoiceId && row.invoiceNumber ? (
                          <span className="inline-flex flex-wrap items-center gap-2">
                            <Link to={`/invoices?created=${row.invoiceId}`} className="link">
                              {row.invoiceNumber}
                            </Link>
                            {row.canRelink && (
                              <button
                                type="button"
                                className="text-xs font-medium text-primary-700 hover:underline disabled:opacity-50"
                                disabled={relinking === row.invoiceId}
                                onClick={() => onRelink(row)}
                              >
                                {relinking === row.invoiceId ? 'Restoring…' : 'Restore links'}
                              </button>
                            )}
                          </span>
                        ) : (
                          '—'
                        )}
                      </td>
                    </>
                  )}
                </tr>
              ))}
            </tbody>
            {rateTotals && (
              <tfoot>
                <tr className="border-t border-gray-200 font-medium">
                  <td className="px-4 py-2.5" colSpan={3}>
                    Total
                  </td>
                  <td className="px-3 py-2.5 text-right tabular-nums">{hoursLabel(rateTotals.hours)}</td>
                  <td className="px-3 py-2.5 text-right tabular-nums">{formatCurrency(rateTotals.list)}</td>
                  <td className="px-3 py-2.5 text-right tabular-nums">
                    {formatCurrency(rateTotals.discount)}
                  </td>
                  <td className="px-3 py-2.5 text-right tabular-nums">{formatCurrency(rateTotals.billed)}</td>
                  <td className="px-3 py-2.5 text-right tabular-nums">
                    {formatCurrency(rateTotals.invoicedBilled)}
                  </td>
                  <td className="px-3 py-2.5 text-right tabular-nums">
                    {formatCurrency(rateTotals.openBilled)}
                  </td>
                  <td className="px-3 py-2.5 text-right tabular-nums">{formatCurrency(rateTotals.earned)}</td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
  );
}

function bucketLabel(bucket: InsightDetailRow['bucket']): string {
  switch (bucket) {
    case 'never_invoiced':
      return 'Not invoiced';
    case 'left_off_invoice':
      return 'Left off an invoice';
    case 'agreed_fee':
      return 'Agreed fee';
    case 'on_open_invoice':
      return 'On a draft or sent invoice';
    case 'link_lost':
      return 'Link missing';
    default:
      return '—';
  }
}

export default Insights;
