import { localeFor } from '../lib/i18n.ts';
import type { SessionRecord } from '../types.ts';
import { bestEstimatedMax, bestSet, exerciseHistory, exerciseProgress } from '../lib/stats.ts';
import { relativeDate } from '../lib/format.ts';
import { t } from '../lib/i18n.ts';

function setLabel(set: { weight?: number; unit: 'kg' | 'lb'; reps?: number; seconds?: number }): string {
  const load = set.weight ? `${set.weight} ${set.unit}` : t('Bodyweight');
  if (set.reps !== undefined) return `${load} × ${set.reps}`;
  if (set.seconds !== undefined) return `${load} · ${set.seconds}s`;
  return load;
}

/** Best set, volume/reps trend and recent sets for one movement, from logged sets only. */
export default function LiftProgress({
  sessions,
  exerciseId,
}: {
  sessions: SessionRecord[];
  exerciseId: string;
}) {
  const points = [...exerciseProgress(sessions, exerciseId, 8)].reverse();
  const best = bestSet(sessions, exerciseId);
  const bestEst = bestEstimatedMax(sessions, exerciseId);
  const recent = exerciseHistory(sessions, exerciseId, 6);

  if (!best && !points.length) {
    return (
      <p className="small muted">{t("No sets logged yet. Log this movement in a strength session and its best set, trend and history appear here.")}</p>
    );
  }

  const useVolume = points.some((point) => point.volume > 0);
  const values = points.map((point) => (useVolume ? point.volume : point.totalReps));
  const max = Math.max(1, ...values);

  return (
    <div className="lift-progress">
      {best && (
        <div className="lift-pr">
          <div>
            <span className="eyebrow">{t("Best set")}</span>
            <p className="display lift-pr-value">
              {best.set.weight ? `${best.set.weight} ${best.set.unit}` : t('Bodyweight')}
            </p>
          </div>
          <span className="tiny muted lift-pr-meta">
            {best.set.reps !== undefined
              ? `${best.set.reps} reps`
              : best.set.seconds !== undefined
                ? `${best.set.seconds}s`
                : ''}{' '}
            · {relativeDate(best.session.startedAt)}
            {bestEst && (
              <span className="block">
                Est. max {bestEst.value} {bestEst.unit}
              </span>
            )}
          </span>
        </div>
      )}

      {points.length > 0 && (
        <>
          <span className="eyebrow">{useVolume ? t('Volume per session') : t('Reps per session')}</span>
          <div
            className="lift-bars"
            role="img"
            aria-label={t('{metric} over the last {count} sessions', {
              metric: useVolume ? t('Volume') : t('Reps'),
              count: points.length,
            })}
          >
            {points.map((point, index) => (
              <div className="lift-bar-col" key={point.sessionId}>
                <span className="lift-bar-track">
                  <span
                  className={`lift-bar${bestEst && bestEst.at === point.at ? ' is-pr' : ''}`}
                  style={{ height: `${Math.max(4, (values[index] / max) * 100)}%` }}
                />
                </span>
                <span className="tiny muted lift-bar-label">
                  {new Date(point.at).toLocaleDateString(localeFor(), { day: 'numeric', month: 'short' })}
                </span>
              </div>
            ))}
          </div>
        </>
      )}

      {recent.length > 0 && (
        <div className="lift-history">
          <span className="eyebrow">{t("Recent sets")}</span>
          {recent.map(({ set, session }, index) => (
            <div className="lift-history-row" key={`${session.id}-${set.setIndex}-${index}`}>
              <span className="small">{setLabel(set)}</span>
              <span className="tiny muted">{relativeDate(session.startedAt)}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
