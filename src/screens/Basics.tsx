import { useState } from 'react';
import { COMBINATIONS, DEFENSE, PUNCHES, describeNotation } from '../data/combinations';
import type { Demo } from '../data/techniques';
import { useStore } from '../lib/store';
import { makeBasicsPlan, makeComboPlan } from '../lib/build';
import { launch } from '../lib/start';
import { PageHead, SectionHead } from '../components/ui';
import TechniqueFigure from '../components/TechniqueFigure';
import { IconArrowRight, IconCamera, IconPlay } from '../components/Icons';

const DEMOS: Record<string, Demo> = {
  '1': 'jab',
  '2': 'cross',
  '3': 'hook',
  '4': 'hook',
  '5': 'uppercut',
  '6': 'uppercut',
};

const HOW: Record<string, string> = {
  '1': 'Lead hand straight out and straight back. It measures the distance and sets up everything else.',
  '2': 'Rear hand down the middle. Turn the rear hip and let the power travel from the floor through the knuckles.',
  '3': 'Lead hand swings around the guard, elbow at shoulder height. Turn the lead foot and hip into it.',
  '4': 'Rear hand hook. Shorter and heavier — useful when the lead hand has just occupied the guard.',
  '5': 'Lead hand up the middle. Dip at the knees, keep the elbow close, drive up through the floor.',
  '6': 'Rear hand uppercut. Same dip and drive, with the rear hip turning through the punch.',
};

const KEY_COMBOS = ['1-2', '1-2-3', '1-1-2', '2-3-2', '3-2-3', '1-2-3-2'];

export default function Basics({ navigate, back }: { navigate: (path: string) => void; back: () => void }) {
  const { state } = useStore();
  const [active, setActive] = useState('1');

  const drill = (notation: string) => {
    const combo = COMBINATIONS.find((c) => c.notation === notation);
    if (combo) launch(makeComboPlan(combo, state.profile.experience, 3), navigate);
  };

  return (
    <div className="screen">
      <PageHead
        eyebrow="Boxing basics"
        title="The numbers."
        sub="Every punch has a number, so a coach can call a combination and you can throw it without translating."
        onBack={back}
      />

      <section className="card basics-hero">
        <span className="eyebrow accent-text">The 60-second version</span>
        <p className="basics-lead">
          1, 2 and 3 are the three punches you will hear most: <strong>jab, cross, lead hook</strong>.
        </p>
        <p className="small muted">
          4, 5 and 6 are the other side of the same three ideas — rear hook, lead uppercut, rear uppercut. A combination
          is just the numbers in order. “1–2–3” means jab, then cross, then lead hook.
        </p>
        <div className="basics-actions">
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => launch(makeBasicsPlan(state.profile.experience), navigate)}
          >
            <IconPlay size={15} /> Start the 6-minute lesson
          </button>
          <button type="button" className="btn btn-ghost" onClick={() => navigate('camera/pad-work')}>
            <IconCamera size={16} /> Try it on pads
          </button>
        </div>
        <p className="tiny muted">The lesson calls each number, gives you 40–50 seconds to drill it, then builds the combo.</p>
      </section>

      <section>
        <SectionHead title="The six punches" />
        <div className="number-grid">
          {Object.entries(PUNCHES).map(([num, punch]) => (
            <button
              key={num}
              type="button"
              className={`number-cell${active === num ? ' is-active' : ''}`}
              aria-pressed={active === num}
              onClick={() => setActive(num)}
            >
              <span className="number-cell-num display">{num}</span>
              <span className="mini-title">{punch.name}</span>
              <span className="tiny muted">{punch.hand} hand</span>
            </button>
          ))}
        </div>

        <div className="card number-detail">
          <div className="number-figure">
            <TechniqueFigure demo={DEMOS[active]} level={state.profile.experience} />
          </div>
          <div>
            <span className="eyebrow">Number {active}</span>
            <h3 className="mini-title">{PUNCHES[active].name}</h3>
            <p className="small muted">{HOW[active]}</p>
            <p className="tiny muted">
              {PUNCHES[active].hand} hand · {PUNCHES[active].short}
            </p>
          </div>
        </div>
      </section>

      <section className="card">
        <SectionHead title="How to read a combination" />
        <div className="call-example" aria-label="1 2 3 means jab, cross, lead hook">
          {['1', '2', '3'].map((token) => (
            <div key={token} className="call-token">
              <span className="display">{token}</span>
              <small>{PUNCHES[token].name}</small>
            </div>
          ))}
        </div>
        <p className="small muted">
          Say it out loud while you throw it: <strong>“one–two–three.”</strong> The dash is just the order. Every
          number is one punch; the hand tells you which side it comes from.
        </p>
        <button type="button" className="btn btn-primary btn-block mt-16" onClick={() => drill('1-2-3')}>
          <IconPlay size={15} /> Drill 1–2–3 for three rounds
        </button>
      </section>

      <section>
        <SectionHead title="Worth knowing" action="All combinations" onAction={() => navigate('combos')} />
        <div className="stack">
          {KEY_COMBOS.map((notation) => {
            const combo = COMBINATIONS.find((c) => c.notation === notation);
            if (!combo) return null;
            return (
              <div key={notation} className="list-card basics-combo">
                <span className="combo-mini display">{notation.replace(/-/g, '–')}</span>
                <span className="list-main">
                  <span className="mini-title">{describeNotation(notation)}</span>
                  <span className="tiny muted block">{combo.instructions}</span>
                </span>
                <button
                  type="button"
                  className="icon-btn"
                  aria-label={`Drill ${notation}`}
                  onClick={() => drill(notation)}
                >
                  <IconPlay size={16} />
                </button>
              </div>
            );
          })}
        </div>
      </section>

      <section className="card">
        <SectionHead title="Defence has names too" />
        <div className="stack basics-defence">
          {Object.entries(DEFENSE).map(([key, item]) => (
            <div key={key} className="defence-row">
              <span className="mini-title">{item.label}</span>
              <span className="tiny muted">{item.detail}</span>
            </div>
          ))}
        </div>
        <button type="button" className="text-link mt-12" onClick={() => navigate('camera/pad-work')}>
          Practise slipping with the camera <IconArrowRight size={14} />
        </button>
        <button type="button" className="text-link mt-12" onClick={() => navigate('footwork')}>
          Learn the footwork that sets it up <IconArrowRight size={14} />
        </button>
      </section>

      <p className="disclaimer">
        The camera checks <strong>hand order</strong>: left hand, right hand, left hand. It cannot tell a hook from a
        straight, so the pad game teaches the pattern and the rhythm — a coach still checks the technique.
      </p>
    </div>
  );
}
