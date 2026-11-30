import { useMemo, useState, type ReactNode } from 'react';
import { useStore } from '../lib/store';
import { EXERCISES, exerciseAliases } from '../data/strength';
import { TECHNIQUES } from '../data/techniques';
import { relativeDate } from '../lib/format';
import { Modal, PageHead, SectionHead } from '../components/ui';
import LiftProgress from '../components/LiftProgress';
import {
  IconArrowRight,
  IconBook,
  IconChart,
  IconDumbbell,
  IconSearch,
  IconTimer,
} from '../components/Icons';

interface Destination {
  label: string;
  detail: string;
  path: string;
}

const DESTINATIONS: Destination[] = [
  { label: 'Boxing timer', detail: 'Rounds, work and rest on the clock', path: 'boxing/boxing' },
  { label: 'Shadowboxing', detail: 'Guided rounds', path: 'boxing/shadow' },
  { label: 'Heavy bag', detail: 'Rounds on the bag', path: 'boxing/bag' },
  { label: 'Strength session', detail: 'Build a session and log every set', path: 'strength' },
  { label: 'Conditioning', detail: 'Intervals and circuits', path: 'conditioning' },
  { label: 'Combinations', detail: 'The numbers worth knowing', path: 'combos' },
  { label: 'Training programs', detail: 'Four-week plans', path: 'programs' },
  { label: 'Week plan', detail: 'Your week and calendar', path: 'week' },
  { label: 'My workouts', detail: 'Sessions you saved', path: 'custom' },
  { label: 'Paste a workout', detail: 'Import text from Notes', path: 'import' },
  { label: 'Technique library', detail: 'Punches, defence, footwork', path: 'techniques' },
  { label: 'Footwork drills', detail: 'Six drills, animated', path: 'footwork' },
  { label: 'Camera coach', detail: 'Counts reps on device', path: 'camera' },
  { label: 'Progress', detail: 'Strength, records and history', path: 'progress' },
  { label: 'Messages', detail: 'Private chats and crews', path: 'circle/chats' },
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
  const needle = query.trim().toLowerCase();

  const results = useMemo(() => {
    if (!needle) return null;
    const hit = (value: string) => value.toLowerCase().includes(needle);
    return {
      movements: EXERCISES.filter(
        (exercise) => hit(exercise.name) || exercise.muscles.some(hit) || exerciseAliases(exercise).some(hit),
      ).slice(0, LIMIT),
      techniques: TECHNIQUES.filter(
        (technique) => hit(technique.name) || hit(technique.summary) || hit(technique.category),
      ).slice(0, LIMIT),
      workouts: state.customWorkouts.filter((workout) => hit(workout.name)).slice(0, LIMIT),
      sessions: state.sessions.filter((session) => hit(session.title)).slice(0, LIMIT),
      destinations: DESTINATIONS.filter((item) => hit(item.label) || hit(item.detail)).slice(0, LIMIT),
    };
  }, [needle, state.customWorkouts, state.sessions]);

  const movement = movementId ? EXERCISES.find((exercise) => exercise.id === movementId) : undefined;
  const destinations = results ? results.destinations : DESTINATIONS.slice(0, 8);
  const empty =
    results !== null &&
    !results.movements.length &&
    !results.techniques.length &&
    !results.workouts.length &&
    !results.sessions.length &&
    !results.destinations.length;

  return (
    <div className="screen">
      <PageHead
        eyebrow="Find"
        title="Find anything."
        sub="Movements, techniques, saved sessions and screens. One search, no menus to remember."
        onBack={back}
      />

      <div className="library-search">
        <IconSearch size={16} />
        <input
          type="search"
          value={query}
          placeholder="Bench, jab, week plan…"
          aria-label="Search movements, techniques, sessions and screens"
          onChange={(event) => setQuery(event.target.value)}
        />
      </div>

      {empty && (
        <p className="small muted">
          Nothing matches that yet. Try a movement (bench), a technique (jab) or a screen (week).
        </p>
      )}

      {results && results.movements.length > 0 && (
        <section>
          <SectionHead title="Movements" />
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
          <SectionHead title="Techniques" />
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

      {results && results.workouts.length > 0 && (
        <section>
          <SectionHead title="My workouts" />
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
          <SectionHead title="Sessions" />
          <div className="stack mt-12">
            {results.sessions.map((session) => (
              <Row
                key={session.id}
                icon={<IconChart size={18} />}
                title={session.title}
                detail={`${relativeDate(session.startedAt)} · ${Math.max(1, Math.round(session.durationSec / 60))} min`}
                onClick={() => navigate('progress/history')}
              />
            ))}
          </div>
        </section>
      )}

      {destinations.length > 0 && (
        <section>
          <SectionHead title={needle ? 'Screens' : 'Jump to'} />
          <div className="stack mt-12">
            {destinations.map((item) => (
              <Row
                key={item.path}
                icon={<IconArrowRight size={18} />}
                title={item.label}
                detail={item.detail}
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
              Close
            </button>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => {
                setMovementId(null);
                navigate('strength');
              }}
            >
              Open strength
            </button>
          </div>
        }
      >
        {movement && <LiftProgress sessions={state.sessions} exerciseId={movement.id} />}
      </Modal>
    </div>
  );
}
