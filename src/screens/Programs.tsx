import { useMemo } from 'react';
import { PROGRAMS, programById, programDays } from '../data/programs.ts';
import { useStore } from '../lib/store.tsx';
import { makeProgramPlan } from '../lib/build.ts';
import { launch } from '../lib/start.ts';
import { PageHead, ProgressBar } from '../components/ui.tsx';
import { IconArrowRight, IconCalendar, IconPlay } from '../components/Icons.tsx';
import { t, tr } from '../lib/i18n.ts';

export default function Programs({ navigate }: { navigate: (path: string) => void }) {
  const { state } = useStore();
  const active = state.program ? programById(state.program.id) : undefined;

  const activeProgress = useMemo(() => {
    if (!active) return { done: 0, total: 0, next: 0 };
    const total = programDays(active).length;
    const done = new Set(
      state.sessions
        .filter((s) => s.programId === active.id && s.programDay)
        .map((s) => s.programDay),
    ).size;
    return { done, total, next: Math.min(done, total - 1) };
  }, [active, state.sessions]);

  return (
    <div className="screen">
      <PageHead
        eyebrow={t('Training programs')}
        title={t("Don't guess. Follow a plan.")}
        sub={t('Four-week blocks with a clear job each session, and recovery built in.')}
      />

      {active && (
        <section className="card active-program">
          <div className="row-between">
            <div>
              <span className="eyebrow accent-text">{t('Active program')}</span>
              <h3 className="display active-program-name">{active.name}</h3>
            </div>
            <span className="chip chip-static">
              {activeProgress.done}/{activeProgress.total}
            </span>
          </div>
          <ProgressBar value={activeProgress.done} max={activeProgress.total} />
          <p className="small muted">
            Next up: <strong className="text">{programDays(active)[activeProgress.next]?.title}</strong>
          </p>
          <div className="combo-actions">
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => launch(makeProgramPlan(active, activeProgress.next, state), navigate)}
            >
              <IconPlay size={15} /> {t('Continue')}
            </button>
            <button type="button" className="btn btn-ghost" onClick={() => navigate(`program/${active.id}`)}>
              {t('Open plan')}
            </button>
          </div>
        </section>
      )}

      <div className="stack">
        {PROGRAMS.map((program) => {
          const days = programDays(program);
          const isActive = active?.id === program.id;
          return (
            <button
              key={program.id}
              type="button"
              className={`program-card${isActive ? ' is-active' : ''}`}
              onClick={() => navigate(`program/${program.id}`)}
            >
              <div className="program-top">
                <span className="train-icon">
                  <IconCalendar size={20} />
                </span>
                <span className="program-meta">
                  <span className="eyebrow">
                    {t('{count} weeks', { count: program.weeks })} · {tr(program.level)}
                  </span>
                  <span className="display program-name">{program.name}</span>
                </span>
                {isActive && <span className="chip chip-static is-accent">{t('Active')}</span>}
              </div>
              <p className="small muted">{program.tagline}</p>
              <div className="chip-wrap">
                {program.focus.map((f) => (
                  <span key={f} className="chip chip-static">
                    {tr(f)}
                  </span>
                ))}
                <span className="chip chip-static">
                  {t('{count} sessions', { count: days.length })}
                </span>
              </div>
              <span className="program-cta">
                {isActive ? t('Open plan') : t('View program')} <IconArrowRight size={16} />
              </span>
            </button>
          );
        })}
      </div>

      <p className="tiny muted center">{t("Programs adapt to your equipment. If a day does not fit your setup, use the train tab and pick something equivalent.")}</p>
    </div>
  );
}
