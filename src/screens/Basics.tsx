import { useState } from 'react';
import { COMBINATIONS, DEFENSE, PUNCHES, describeNotation } from '../data/combinations.ts';
import type { Demo } from '../data/techniques.ts';
import { useStore } from '../lib/store.tsx';
import { makeBasicsPlan, makeComboPlan } from '../lib/build.ts';
import { launch } from '../lib/start.ts';
import { PageHead, SectionHead } from '../components/ui.tsx';
import TechniqueFigure from '../components/TechniqueFigure.tsx';
import { IconArrowRight, IconCamera, IconPlay } from '../components/Icons.tsx';
import { t, tr } from '../lib/i18n.ts';

const DEMOS: Record<string, Demo> = {
  '1': 'jab',
  '2': 'cross',
  '3': 'hook',
  '4': 'hook',
  '5': 'uppercut',
  '6': 'uppercut',
};

const HOW: Record<string, string> = {
  '1': t('Lead hand straight out and straight back. It measures the distance and sets up everything else.'),
  '2': t('Rear hand down the middle. Turn the rear hip and let the power travel from the floor through the knuckles.'),
  '3': t('Lead hand swings around the guard, elbow at shoulder height. Turn the lead foot and hip into it.'),
  '4': t('Rear hand hook. Shorter and heavier — useful when the lead hand has just occupied the guard.'),
  '5': t('Lead hand up the middle. Dip at the knees, keep the elbow close, drive up through the floor.'),
  '6': t('Rear hand uppercut. Same dip and drive, with the rear hip turning through the punch.'),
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
        eyebrow={t('Boxing basics')}
        title={t('The numbers.')}
        sub={t('Every punch has a number, so a coach can call a combination and you can throw it without translating.')}
        onBack={back}
      />

      <section className="card basics-hero">
        <span className="eyebrow accent-text">{t('The 60-second version')}</span>
        <p className="basics-lead">
          {t('1, 2 and 3 are the three punches you will hear most:')} {' '}
          <strong>{t('jab, cross, lead hook')}</strong>.
        </p>
        <p className="small muted">
          {t('4, 5 and 6 are the other side of the same three ideas — rear hook, lead uppercut, rear uppercut. A combination is just the numbers in order. “1–2–3” means jab, then cross, then lead hook.')}
        </p>
        <div className="basics-actions">
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => launch(makeBasicsPlan(state.profile.experience), navigate)}
          >
            <IconPlay size={15} /> {t('Start the 6-minute lesson')}
          </button>
          <button type="button" className="btn btn-ghost" onClick={() => navigate('camera/pad-work')}>
            <IconCamera size={16} /> {t('Try it on pads')}
          </button>
        </div>
        <p className="tiny muted">{t('The lesson calls each number, gives you 40–50 seconds to drill it, then builds the combo.')}</p>
      </section>

      <section>
        <SectionHead title={t('The six punches')} />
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
              <span className="tiny muted">{t('{hand} hand', { hand: tr(punch.hand) })}</span>
            </button>
          ))}
        </div>

        <div className="card number-detail">
          <div className="number-figure">
            <TechniqueFigure demo={DEMOS[active]} level={state.profile.experience} />
          </div>
          <div>
            <span className="eyebrow">{t('Number {count}', { count: active })}</span>
            <h3 className="mini-title">{PUNCHES[active].name}</h3>
            <p className="small muted">{HOW[active]}</p>
            <p className="tiny muted">
              {t('{hand} hand', { hand: tr(PUNCHES[active].hand) })} · {PUNCHES[active].short}
            </p>
          </div>
        </div>
      </section>

      <section className="card">
        <SectionHead title={t('How to read a combination')} />
        <div className="call-example" aria-label={t("1 2 3 means jab, cross, lead hook")}>
          {['1', '2', '3'].map((token) => (
            <div key={token} className="call-token">
              <span className="display">{token}</span>
              <small>{PUNCHES[token].name}</small>
            </div>
          ))}
        </div>
        <p className="small muted">
          {t('Say it out loud while you throw it:')} <strong>{t('“one–two–three.”')}</strong>{' '}
          {t('The dash is just the order. Every number is one punch; the hand tells you which side it comes from.')}
        </p>
        <button type="button" className="btn btn-primary btn-block mt-16" onClick={() => drill('1-2-3')}>
          <IconPlay size={15} /> {t('Drill 1–2–3 for three rounds')}
        </button>
      </section>

      <section>
        <SectionHead title={t('Worth knowing')} action={t('All combinations')} onAction={() => navigate('combos')} />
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
                  aria-label={t('Drill {notation}', { notation })}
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
        <SectionHead title={t('Defence has names too')} />
        <div className="stack basics-defence">
          {Object.entries(DEFENSE).map(([key, item]) => (
            <div key={key} className="defence-row">
              <span className="mini-title">{item.label}</span>
              <span className="tiny muted">{item.detail}</span>
            </div>
          ))}
        </div>
        <button type="button" className="text-link mt-12" onClick={() => navigate('camera/pad-work')}>
          {t('Practise slipping with the camera')} <IconArrowRight size={14} />
        </button>
        <button type="button" className="text-link mt-12" onClick={() => navigate('footwork')}>
          {t('Learn the footwork that sets it up')} <IconArrowRight size={14} />
        </button>
      </section>

      <p className="disclaimer">
        {t('The camera checks')} <strong>{t('hand order')}</strong>{' '}
        {t(': left hand, right hand, left hand. It cannot tell a hook from a straight, so the pad game teaches the pattern and the rhythm — a coach still checks the technique.')}
      </p>
    </div>
  );
}
