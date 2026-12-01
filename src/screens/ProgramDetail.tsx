import { useMemo } from 'react';
import { programById, programDays } from '../data/programs.ts';
import { useStore } from '../lib/store.tsx';
import { makeProgramPlan } from '../lib/build.ts';
import { launch } from '../lib/start.ts';
import { PageHead, ProgressBar } from '../components/ui.tsx';
import { IconCheck, IconPlay } from '../components/Icons.tsx';
import { IconTimer } from '../components/Icons.tsx';
import { t, tr } from '../lib/i18n.ts';
import { minutes } from '../lib/format.ts';

const TYPE_LABEL: Record<string, string> = {
  boxing: 'Boxing',
  shadowboxing: 'Shadowboxing',
  combinations: 'Combinations',
  conditioning: 'Conditioning',
  strength: 'Strength',
  recovery: 'Recovery',
};

export default function ProgramDetail({
  id,
  navigate,
  back,
}: {
  id: string;
  navigate: (path: string) => void;
  back: () => void;
}) {
  const { state, startProgram, stopProgram } = useStore();
  const program = programById(id);
  const done = useMemo(
    () =>
      new Set(
        state.sessions
          .filter((s) => (program ? s.programId === program.id : false) && s.programDay)
          .map((s) => s.programDay as number),
      ),
    [state.sessions, program],
  );

  if (!program) {
    return <PageHead title={t('Program not found')} onBack={back} />;
  }

  const days = programDays(program);
  const isActive = state.program?.id === program.id;
  const firstUnfinished = days.findIndex((_, i) => !done.has(i + 1));
  const nextIndex = firstUnfinished === -1 ? days.length - 1 : Math.min(firstUnfinished, days.length - 1);

  const startDay = (index: number) => {
    if (!isActive) startProgram(program.id);
    launch(makeProgramPlan(program, index, state), navigate);
  };

  let runningIndex = 0;

  return (
    <div className="screen">
      <PageHead
        eyebrow={`${program.weeks} weeks · ${program.level}`}
        title={program.name}
        sub={program.tagline}
        onBack={back}
      />

      <div className="chip-wrap">
        {program.focus.map((f) => (
          <span key={f} className="chip chip-static">
            {f}
          </span>
        ))}
        <span className="chip chip-static">{days.length} sessions</span>
      </div>

      <div className="card">
        <p className="small">{program.description}</p>
        <div className="program-progress">
          <div className="row-between">
            <span className="eyebrow">{t('Progress')}</span>
            <span className="tiny muted">{done.size} of {days.length}</span>
          </div>
          <ProgressBar value={done.size} max={days.length} />
        </div>
        <div className="combo-actions">
          <button type="button" className="btn btn-primary" onClick={() => startDay(nextIndex)}>
            <IconPlay size={15} /> {isActive ? `Continue · Day ${nextIndex + 1}` : t('Start program')}
          </button>
          {isActive && (
            <button type="button" className="btn btn-ghost" onClick={stopProgram}>
              Leave program
            </button>
          )}
        </div>
        {!isActive && (
          <p className="tiny muted mt-12">
            {t('Starting the program pins your daily recommendation to the plan. You can leave at any time.')}
          </p>
        )}
      </div>

      <div className="stack">
        {program.schedule.map((week, wi) => (
          <section key={wi} className="card week-card">
            <div className="week-head">
              <span className="eyebrow">Week {wi + 1}</span>
              <span className="mini-title">{week.focus}</span>
            </div>
            <div className="stack">
              {week.sessions.map((day) => {
                const index = runningIndex;
                runningIndex += 1;
                const complete = done.has(index + 1);
                return (
                  <div key={`${wi}-${index}`} className={`day-row${complete ? ' is-done' : ''}`}>
                    <span className="day-num display">{String(index + 1).padStart(2, '0')}</span>
                    <span className="day-main">
                      <span className="day-title">{day.title}</span>
                      <span className="tiny muted block">
                        {tr(TYPE_LABEL[day.type] ?? day.type)} · {minutes(day.minutes)}
                      </span>
                      <span className="tiny muted block day-detail">{day.detail}</span>
                    </span>
                    {complete ? (
                      <span className="day-check" aria-label={t('Completed')}>
                        <IconCheck size={15} />
                      </span>
                    ) : (
                      <button type="button" className="icon-btn filled" aria-label={`Start ${day.title}`} onClick={() => startDay(index)}>
                        <IconPlay size={14} />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </section>
        ))}
      </div>

      <div className="notice">
        <IconTimer size={16} /> {program.restNote}
      </div>

      <p className="tiny muted center">
        {t('Plan a rest day when life gets busy. Skipping a session is not failure — forcing a bad one is.')}
      </p>
    </div>
  );
}
