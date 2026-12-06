import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { insightsApi } from '../../services/api';
import type { InsightDetailRow, InsightSummary, SavedInsight } from '../../types';
import { savedDetailBucket, savedInsightHref, savedInsightParams } from '../../utils/insightQuery';
import { SavedInsightCard } from './SavedInsightCard';

export function ProjectInsightPins({ projectId }: { projectId: string }) {
  const [pins, setPins] = useState<SavedInsight[]>([]);
  const [cards, setCards] = useState<
    Record<string, { summary: InsightSummary | null; rows: InsightDetailRow[] }>
  >({});
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await insightsApi.listSaved(projectId);
        const list = res.data || [];
        if (cancelled) return;
        setPins(list);
        const loadedCards = await Promise.all(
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
        if (!cancelled) {
          setCards(
            Object.fromEntries(
              loadedCards.map((card) => [card.id, { summary: card.summary, rows: card.rows }])
            )
          );
        }
      } catch (err) {
        console.error(err);
      } finally {
        if (!cancelled) setLoaded(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [projectId]);

  return (
    <div className="space-y-3">
      {!loaded ? (
        <p className="text-sm text-[var(--admin-text-3)]">Loading pinned modules…</p>
      ) : pins.length === 0 ? (
        <p className="text-sm text-[var(--admin-text-2)]">
          No Insights module is pinned here.{' '}
          <Link to="/reports/insights" className="link">
            Save a view
          </Link>{' '}
          and choose “Show on that project’s page.”
        </p>
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {pins.map((pin) => (
            <SavedInsightCard
              key={pin._id}
              saved={pin}
              summary={cards[pin._id]?.summary || null}
              rows={cards[pin._id]?.rows || []}
              to={savedInsightHref(pin)}
            />
          ))}
        </div>
      )}
    </div>
  );
}
