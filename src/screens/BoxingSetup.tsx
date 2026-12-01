import { useMemo, useState } from 'react';
import type { Level } from '../types.ts';
import type { Focus } from '../data/combinations.ts';
import { FOCUS_TAGS } from '../data/combinations.ts';
import { useStore } from '../lib/store.tsx';
import { makeBoxingPlan, makeShadowboxPlan, planMinutes, shadowboxThemes } from '../lib/build.ts';
import { launch } from '../lib/start.ts';
import { PageHead, SectionHead, Segmented, Stepper } from '../components/ui.tsx';
import { IconBolt, IconPlay, IconTimer } from '../components/Icons.tsx';
import { t, tr } from '../lib/i18n.ts';
import { minutes } from '../lib/format.ts';

const PRESETS = [
  { name: 'Beginner', rounds: 3, work: 120, rest: 45 },
  { name: 'Classic', rounds: 3, work: 180, rest: 60 },
  { name: 'Camp', rounds: 6, work: 180, rest: 60 },
  { name: 'Conditioning', rounds: 8, work: 120, rest: 30 },
  { name: 'Sprints', rounds: 10, work: 60, rest: 30 },
];

const SHADOW_DURATIONS = [5, 10, 15, 20, 30];
const LEVELS: Level[] = ['Beginner', 'Intermediate', 'Advanced'];

export default function BoxingSetup({
  mode: initialMode,
  navigate,
  back,
}: {
  mode?: string;
  navigate: (path: string) => void;
  back: () => void;
}) {
  const { state, setSettings } = useStore();
  const isShadow = initialMode === 'shadow';
  const [mode, setMode] = useState<'boxing' | 'shadow'>(isShadow ? 'shadow' : 'boxing');
  // Whatever was picked last time is where the timer opens again.
  const [rounds, setRounds] = useState(state.settings.timerDefaults.rounds);
  const [workSec, setWorkSec] = useState(state.settings.timerDefaults.workSec);
  const [restSec, setRestSec] = useState(state.settings.timerDefaults.restSec);
  const [level, setLevel] = useState<Level>(state.profile.experience);
  const [focus, setFocus] = useState<Focus | null>(null);
  const [shadowMinutes, setShadowMinutes] = useState(15);
  const isBag = initialMode === 'bag';

  const totalMinutes = useMemo(() => {
    if (mode === 'shadow') return shadowMinutes;
    return Math.round((rounds * workSec + (rounds - 1) * restSec + 8) / 60);
  }, [mode, rounds, workSec, restSec, shadowMinutes]);

  const activePreset = PRESETS.find((p) => p.rounds === rounds && p.work === workSec && p.rest === restSec);
  const shadowRounds = Math.round((shadowMinutes * 60) / 150);

  const start = () => {
    if (mode === 'shadow') {
      launch(makeShadowboxPlan(shadowMinutes, level), navigate);
      return;
    }
    setSettings({ timerDefaults: { rounds, workSec, restSec } });
    const plan = makeBoxingPlan({
      rounds,
      workSec,
      restSec,
      level,
      focus,
      title: isBag ? t('Heavy bag rounds') : 'Boxing rounds',
      summary: `${rounds} × ${workSec >= 60 ? `${Math.round(workSec / 60 * 10) / 10} min` : `${workSec}s`} rounds with ${restSec}s rest.`,
    });
    launch(plan, navigate);
  };

  return (
    <div className="screen">
      <PageHead
        eyebrow={t('Boxing')}
        title={mode === 'shadow' ? 'Shadowboxing' : t('Round timer')}
        sub={
          mode === 'shadow'
            ? t('Pick a length. The corner builds the rounds: warm-up, technique, defence, speed, finisher.')
            : t('Your rounds, your rules. Sounds and voice cues are optional.')
        }
        onBack={back}
      />

      <Segmented
        options={['Boxing timer', 'Shadowboxing'] as const}
        value={mode === 'shadow' ? 'Shadowboxing' : 'Boxing timer'}
        onChange={(v) => setMode(v === 'Shadowboxing' ? 'shadow' : 'boxing')}
      />

      {mode === 'shadow' ? (
        <>
          <section className="card">
            <span className="eyebrow">{t('Session length')}</span>
            <div className="chip-wrap mt-12">
              {SHADOW_DURATIONS.map((m) => (
                <button
                  key={m}
                  type="button"
                  className={`chip${shadowMinutes === m ? ' is-on' : ''}`}
                  onClick={() => setShadowMinutes(m)}
                >
                  {minutes(m)}
                </button>
              ))}
            </div>
            <p className="tiny muted mt-12">
              {t('{rounds} rounds of 2 minutes with 30 seconds rest — about {minutes} minutes including the breaks.', {
                rounds: shadowRounds,
                minutes: shadowMinutes,
              })}
            </p>
          </section>

          <section className="card">
            <span className="eyebrow">{t("Level")}</span>
            <div className="mt-12">
              <Segmented options={LEVELS} value={level} onChange={setLevel} />
            </div>
          </section>

          <section className="card">
            <span className="eyebrow">{t('Round plan')}</span>
            <ol className="theme-list">
              {shadowboxThemes(shadowRounds).map((t, i) => (
                <li key={i} className="theme-row">
                  <span className="theme-num display">{i + 1}</span>
                  <span>
                    <span className="mini-title">{t.name}</span>
                    <span className="tiny muted block">{t.cue}</span>
                  </span>
                </li>
              ))}
            </ol>
          </section>
        </>
      ) : (
        <>
          <section className="card">
            <div className="row-between">
              <span className="eyebrow">{t('Presets')}</span>
              <span className="tiny muted">{activePreset ? activePreset.name : t('Custom')}</span>
            </div>
            <div className="chip-wrap mt-12">
              {PRESETS.map((p) => (
                <button
                  key={p.name}
                  type="button"
                  className={`chip${activePreset?.name === p.name ? ' is-on' : ''}`}
                  onClick={() => {
                    setRounds(p.rounds);
                    setWorkSec(p.work);
                    setRestSec(p.rest);
                  }}
                >
                  {tr(p.name)} · {p.rounds}×{Math.round(p.work / 60)}/{p.rest}s
                </button>
              ))}
            </div>
          </section>

          <section className="card stepper-card">
            <Stepper label={t('Rounds')} value={rounds} onChange={setRounds} min={1} max={20} />
            <div className="divider" />
            <Stepper
              label={t('Round length')}
              value={workSec}
              display={`${Math.floor(workSec / 60)}:${String(workSec % 60).padStart(2, '0')}`}
              onChange={setWorkSec}
              min={30}
              max={300}
              step={15}
            />
            <div className="divider" />
            <Stepper
              label={t('Rest')}
              value={restSec}
              display={`${restSec}s`}
              onChange={setRestSec}
              min={15}
              max={180}
              step={15}
            />
          </section>

          <section className="card">
            <span className="eyebrow">{t("Level")}</span>
            <div className="mt-12">
              <Segmented options={LEVELS} value={level} onChange={setLevel} />
            </div>
          </section>

          <section className="card">
            <span className="eyebrow">{t('Focus')}</span>
            <p className="tiny muted mt-6">{t('Optional. Shapes the combinations the corner calls.')}</p>
            <div className="chip-wrap mt-12">
              {FOCUS_TAGS.map((f) => (
                <button
                  key={f}
                  type="button"
                  className={`chip${focus === f ? ' is-on' : ''}`}
                  onClick={() => setFocus(focus === f ? null : f)}
                >
                  {tr(f)}
                </button>
              ))}
            </div>
          </section>

          {isBag && !state.profile.hasBag && (
            <p className="notice">
              {t('You did not list a heavy bag. If you do not have one, shadowbox the same rounds — the cues work either way.')}
            </p>
          )}
        </>
      )}

      <div className="session-summary card">
        <div className="summary-row">
          <div>
            <span className="eyebrow">{t('Session')}</span>
            <p className="display summary-value">{minutes(totalMinutes)}</p>
          </div>
          <div className="summary-meta">
            <span>
              <IconTimer size={15} />
              {t('{count} rounds', { count: mode === 'shadow' ? shadowRounds : rounds })}
            </span>
            <span>
              <IconBolt size={15} /> {tr(level)}
            </span>
          </div>
        </div>
        <button type="button" className="btn btn-primary btn-lg btn-block" onClick={start}>
          <IconPlay size={16} /> {t('Start session')}
        </button>
      </div>

      <section className="card small-note">
        <SectionHead title={t('Before you start')} />
        <ul className="bullet-list">
          <li>{t('Wrap your hands if you are hitting a bag. Never punch a bag bare-knuckle.')}</li>
          <li>{t('Find a clear space and warm up for a minute before the first bell.')}</li>
          <li>{t('If your form breaks, slow down. Stop if anything hurts.')}</li>
        </ul>
      </section>
    </div>
  );
}
