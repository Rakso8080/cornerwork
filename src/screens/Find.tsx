import { useMemo, useState, type ReactNode } from 'react';
import { t, tr } from '../lib/i18n.ts';
import { useStore } from '../lib/store.tsx';
import { EXERCISES, exerciseAliases } from '../data/strength.ts';
import { TECHNIQUES } from '../data/techniques.ts';
import { dayKey, minutes, relativeDate } from '../lib/format.ts';
import { classWhenLabel, EVENT_TYPE_LABEL } from '../lib/classes.ts';
import { matchesText, foldText } from '../lib/search.ts';
import { Modal, PageHead, SectionHead } from '../components/ui.tsx';
import LiftProgress from '../components/LiftProgress.tsx';
import {
  IconArrowRight,
  IconBook,
  IconCalendar,
  IconChart,
  IconDumbbell,
  IconSearch,
  IconTimer,
} from '../components/Icons.tsx';

interface Destination {
  label: string;
  detail: string;
  path: string;
}

const DESTINATIONS: Destination[] = [
  { label: 'Boxing timer', detail: t('Rounds, work and rest on the clock'), path: 'boxing/boxing' },
  { label: 'Shadowboxing', detail: 'Guided rounds', path: 'boxing/shadow' },
  { label: 'Heavy bag', detail: 'Rounds on the bag', path: 'boxing/bag' },
  { label: 'Strength session', detail: t('Build a session and log every set'), path: 'strength' },
  { label: 'Conditioning', detail: t('Intervals and circuits'), path: 'conditioning' },
  { label: 'Combinations', detail: t('The numbers worth knowing'), path: 'combos' },
  { label: 'Training programs', detail: t('Four-week plans'), path: 'programs' },
  { label: 'Week plan', detail: t('Your week and calendar'), path: 'week' },
  { label: 'My workouts', detail: t('Sessions you saved'), path: 'custom' },
  { label: 'Paste a workout', detail: t('Import text from Notes'), path: 'import' },
  { label: 'Technique library', detail: t('Punches, defence, footwork'), path: 'techniques' },
  { label: t('Footwork drills'), detail: t('Six drills, animated'), path: 'footwork' },
  { label: 'Camera coach', detail: t('Counts reps on device'), path: 'camera' },
  { label: t('Progress'), detail: t('Strength, records and history'), path: 'progress' },
  { label: 'Messages', detail: t('Private chats and crews'), path: 'circle/chats' },
];

const LIMIT = 6;

function Row({
  icon,
  title,
  detail,
  onClick,
}: {
  icon: ReactNode;
  title: string;
  detail: string;
  onClick: () => void;
}) {
  return (
    <button type="button" className="list-card" onClick={onClick}>
      <span className="train-icon sm">{icon}</span>
      <span className="list-main">
        <span className="mini-title">{title}</span>
        <span className="tiny muted block">{detail}</span>
      </span>
      <IconArrowRight size={16} />
    </button>
  );
}

export default function Find({ navigate, back }: { navigate: (path: string) => void; back: () => void }) {
  const { state } = useStore();
  const [query, setQuery] = useState('');
  const [movementId, setMovementId] = useState<string | null>(null);
  // Folded so Persian input matches regardless of Arabic/Persian letter forms,
  // ZWNJ and Persian digits.
  const needle = foldText(query);

  const results = useMemo(() => {
    if (!needle) return null;
    const hit = (value: string | undefined) => matchesText(value, needle);
    const today = dayKey();
    // Classes keep upcoming first, then the most recent ones.
    const classes = state.calendar
      .filter(
        (event) =>
          hit(event.title) || hit(event.location ?? '') || hit(event.coach ?? '') || hit(event.note ?? ''),
      )
      .sort((a, b) => {
        const aPast = a.date < today ? 1 : 0;
        const bPast = b.date < today ? 1 : 0;
        if (aPast !== bPast) return aPast - bPast;
        const order = `${a.date} ${a.start ?? ''}`.localeCompare(`${b.date} ${b.start ?? ''}`);
        return aPast ? -order : order;
      })
      .slice(0, LIMIT);
    return {
      movements: EXERCISES.filter(
        (exercise) => hit(exercise.name) || exercise.muscles.some(hit) || exerciseAliases(exercise).some(hit),
      ).slice(0, LIMIT),
      techniques: TECHNIQUES.filter(
        (technique) => hit(technique.name) || hit(technique.summary) || hit(technique.category),
      ).slice(0, LIMIT),
      classes,
      workouts: state.customWorkouts
        .filter(
          (workout) =>
            hit(workout.name) || hit(workout.note) || workout.blocks.some((block) => hit(block.label)),
        )
        .slice(0, LIMIT),
      sessions: state.sessions
        .filter(
          (session) =>
            hit(session.title) ||
            hit(session.notes ?? '') ||
            hit(session.focus ?? '') ||
            session.exercises.some(hit),
        )
        .slice(0, LIMIT),
      destinations: DESTINATIONS.filter(
        (item) => hit(item.label) || hit(tr(item.label)) || hit(item.detail) || hit(tr(item.detail)),
      ).slice(0, LIMIT),
    };
  }, [needle, state.customWorkouts, state.sessions, state.calendar]);

  const movement = movementId ? EXERCISES.find((exercise) => exercise.id === movementId) : undefined;
  const destinations = results ? results.destinations : DESTINATIONS.slice(0, 8);
  const empty =
    results !== null &&
    !results.movements.length &&
    !results.techniques.length &&
    !results.classes.length &&
    !results.workouts.length &&
    !results.sessions.length &&
    !results.destinations.length;

  return (
    <div className="screen">
      <PageHead
        eyebrow={t('Find')}
        title={t('Find anything.')}
        sub={t('Movements, techniques, classes, saved sessions and screens. One search, no menus to remember.')}
        onBack={back}
      />

      <div className="library-search">
        <IconSearch size={16} />
        <input
          type="search"
          value={query}
          placeholder={t('Bench, jab, boxing class…')}
          aria-label={t('Search movements, techniques, classes, sessions and screens')}
          onChange={(event) => setQuery(event.target.value)}
        />
      </div>

      {empty && (
        <p className="small muted">{t("Nothing matches that yet. Try a movement (bench), a technique (jab), a class (boxing) or a screen (week).")}</p>
      )}

      {results && results.movements.length > 0 && (
        <section>
          <SectionHead title={t('Movements')} />
          <div className="stack mt-12">
            {results.movements.map((exercise) => (
              <Row
                key={exercise.id}
                icon={<IconDumbbell size={18} />}
                title={exercise.name}
                detail={`${exercise.category} · ${exercise.muscles.slice(0, 2).join(' · ')}`}
                onClick={() => setMovementId(exercise.id)}
              />
            ))}
          </div>
        </section>
      )}

      {results && results.techniques.length > 0 && (
        <section>
          <SectionHead title={t('Techniques')} />
          <div className="stack mt-12">
            {results.techniques.map((technique) => (
              <Row
                key={technique.id}
                icon={<IconBook size={18} />}
                title={technique.name}
                detail={`${technique.category}${technique.number ? ` · number ${technique.number}` : ''}`}
                onClick={() => navigate(`technique/${technique.id}`)}
              />
            ))}
          </div>
        </section>
      )}

      {results && results.classes.length > 0 && (
        <section>
          <SectionHead title={t('Classes')} />
          <div className="stack mt-12">
            {results.classes.map((event) => (
              <Row
                key={event.id}
                icon={<IconCalendar size={18} />}
                title={event.title}
                detail={[classWhenLabel(event), event.location, EVENT_TYPE_LABEL[event.type]]
                  .filter(Boolean)
                  .join(' · ')}
                onClick={() => navigate('week/calendar')}
              />
            ))}
          </div>
        </section>
      )}

      {results && results.workouts.length > 0 && (
        <section>
          <SectionHead title={t('My workouts')} />
          <div className="stack mt-12">
            {results.workouts.map((workout) => (
              <Row
                key={workout.id}
                icon={<IconTimer size={18} />}
                title={workout.name}
                detail={`${workout.blocks.length} exercises · saved workout`}
                onClick={() => navigate(`custom/${workout.id}`)}
              />
            ))}
          </div>
        </section>
      )}

      {results && results.sessions.length > 0 && (
        <section>
          <SectionHead title={t('Sessions')} />
          <div className="stack mt-12">
            {results.sessions.map((session) => (
              <Row
                key={session.id}
                icon={<IconChart size={18} />}
                title={session.title}
                detail={`${relativeDate(session.startedAt)} · ${minutes(Math.max(1, Math.round(session.durationSec / 60)))}`}
                onClick={() => navigate('progress/history')}
              />
            ))}
          </div>
        </section>
      )}

      {destinations.length > 0 && (
        <section>
          <SectionHead title={needle ? t('Screens') : t('Jump to')} />
          <div className="stack mt-12">
            {destinations.map((item) => (
              <Row
                key={item.path}
                icon={<IconArrowRight size={18} />}
                title={tr(item.label)}
                detail={tr(item.detail)}
                onClick={() => navigate(item.path)}
              />
            ))}
          </div>
        </section>
      )}

      <Modal
        open={Boolean(movement)}
        onClose={() => setMovementId(null)}
        title={movement?.name ?? 'Movement'}
        footer={
          <div className="modal-actions">
            <button type="button" className="btn btn-ghost" onClick={() => setMovementId(null)}>
              {t("Close")}
            </button>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => {
                setMovementId(null);
                navigate('strength');
              }}
            >
              {t('Open strength')}
            </button>
          </div>
        }
      >
        {movement && <LiftProgress sessions={state.sessions} exerciseId={movement.id} />}
      </Modal>
    </div>
  );
}
