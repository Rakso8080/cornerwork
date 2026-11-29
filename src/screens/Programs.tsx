import { useMemo } from 'react';
import { PROGRAMS, programById, programDays } from '../data/programs';
import { useStore } from '../lib/store';
import { makeProgramPlan } from '../lib/build';
import { launch } from '../lib/start';
import { PageHead, ProgressBar } from '../components/ui';
import { IconArrowRight, IconCalendar, IconPlay } from '../components/Icons';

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
        eyebrow="Training programs"
        title="Don't guess. Follow a plan."
        sub="Four-week blocks with a clear job each session, and recovery built in."
      />

      {active && (
        <section className="card active-program">
          <div className="row-between">
            <div>
              <span className="eyebrow accent-text">Active program</span>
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
              <IconPlay size={15} /> Continue
            </button>
            <button type="button" className="btn btn-ghost" onClick={() => navigate(`program/${active.id}`)}>
              Open plan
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
                  <span className="eyebrow">{program.weeks} weeks · {program.level}</span>
                  <span className="display program-name">{program.name}</span>
                </span>
                {isActive && <span className="chip chip-static is-accent">Active</span>}
              </div>
              <p className="small muted">{program.tagline}</p>
              <div className="chip-wrap">
                {program.focus.map((f) => (
                  <span key={f} className="chip chip-static">
                    {f}
                  </span>
                ))}
                <span className="chip chip-static">{days.length} sessions</span>
              </div>
              <span className="program-cta">
                {isActive ? 'Open plan' : 'View program'} <IconArrowRight size={16} />
              </span>
            </button>
          );
        })}
      </div>

      <p className="tiny muted center">
        Programs adapt to your equipment. If a day does not fit your setup, use the train tab and pick something
        equivalent.
      </p>
    </div>
  );
}
