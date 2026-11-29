import { useState } from 'react';
import { CONDITIONING, type ConditioningWorkout } from '../data/conditioning';
import { useStore } from '../lib/store';
import { makeConditioningPlan, planMinutes } from '../lib/build';
import { launch } from '../lib/start';
import { PageHead } from '../components/ui';
import { IconBolt, IconChevronRight, IconPlay } from '../components/Icons';

function totalMinutes(w: ConditioningWorkout, circuits = w.circuits) {
  return Math.round((circuits * w.exercises.length * (w.workSec + w.restSec)) / 60);
}

export default function Conditioning({ navigate, back }: { navigate: (path: string) => void; back: () => void }) {
  const { state } = useStore();
  const [openId, setOpenId] = useState<string | null>(null);
  const [circuits, setCircuits] = useState<Record<string, number>>({});
  const level = state.profile.experience;
  const order = { Beginner: 0, Intermediate: 1, Advanced: 2 } as const;

  return (
    <div className="screen">
      <PageHead
        eyebrow="Conditioning"
        title="Build the engine."
        sub="Intervals and circuits with a warm-up, real work, and a plan for how hard to go."
        onBack={back}
      />

      <div className="notice">
        Always warm up for five minutes first. If you cannot hold technique, slow the pace before you stop.
      </div>

      <div className="stack">
        {CONDITIONING.map((w) => {
          const c = circuits[w.id] ?? w.circuits;
          const isOpen = openId === w.id;
          const tooHard = order[w.level] > order[level];
          return (
            <div key={w.id} className={`card workout-card${isOpen ? ' is-open' : ''}`}>
              <button
                type="button"
                className="workout-head"
                onClick={() => setOpenId(isOpen ? null : w.id)}
                aria-expanded={isOpen}
              >
                <span className="train-icon sm">
                  <IconBolt size={18} />
                </span>
                <span className="list-main">
                  <span className="mini-title">{w.name}</span>
                  <span className="tiny muted block">{w.tagline}</span>
                  <span className="chip-wrap mt-8">
                    <span className="chip chip-static">{w.level}</span>
                    <span className="chip chip-static">{w.workSec}s / {w.restSec}s</span>
                    <span className="chip chip-static">{totalMinutes(w, c)} min</span>
                  </span>
                </span>
                <IconChevronRight size={18} />
              </button>

              {isOpen && (
                <div className="workout-body">
                  {tooHard && (
                    <p className="notice">
                      This one is written for {w.level.toLowerCase()} athletes. Scale it down: {w.scaling.easier}
                    </p>
                  )}
                  <div className="workout-meta-row">
                    <span>
                      <strong>{w.type}</strong>
                      <span className="tiny muted block">Format</span>
                    </span>
                    <span>
                      <strong>{w.intensity}</strong>
                      <span className="tiny muted block">Intensity</span>
                    </span>
                    <span>
                      <strong>{w.circuits}</strong>
                      <span className="tiny muted block">Circuits</span>
                    </span>
                  </div>

                  <ol className="step-list">
                    {w.exercises.map((ex, i) => (
                      <li key={i}>
                        <strong>{ex.name}</strong> — {ex.detail}
                      </li>
                    ))}
                  </ol>

                  <p className="small muted">{w.note}</p>

                  <div className="scale-row">
                    <span className="tiny muted">Circuits</span>
                    <div className="chip-wrap">
                      {[1, 2, 3, 4, 5].map((n) => (
                        <button
                          key={n}
                          type="button"
                          className={`chip${c === n ? ' is-on' : ''}`}
                          onClick={() => setCircuits((prev) => ({ ...prev, [w.id]: n }))}
                        >
                          {n}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="scale-note">
                    <p className="tiny muted">
                      <strong>Easier:</strong> {w.scaling.easier}
                    </p>
                    <p className="tiny muted">
                      <strong>Harder:</strong> {w.scaling.harder}
                    </p>
                  </div>

                  <button
                    type="button"
                    className="btn btn-primary btn-block"
                    onClick={() => launch(makeConditioningPlan(w, c), navigate)}
                  >
                    <IconPlay size={15} /> Start · {totalMinutes(w, c)} min
                  </button>
                </div>
              )}
            </div>
          );
        })}
      </div>

      <p className="tiny muted center">
        Conditioning sessions count toward your weekly minutes but not your boxing rounds.
      </p>
    </div>
  );
}
